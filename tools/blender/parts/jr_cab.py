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


# Pivot, blade linkage and tip positions at rest. The other tip is
# mirrored about the linkage. Heights and lateral locations in metres.
WIPERS = {
    'low': (((.255, 2.126), (-.295, 2.306), (-.605, 2.356)),
            ((.989, 2.126), (.438, 2.315), (.115, 2.355))),
    # The position is set for each photographed unit, not a universal
    # parking angle for the line. B11 and both Matsudo cars sit lower.
    'sobu': (((.255, 2.126), (-.296, 2.252), (-.632, 2.260)),
             ((.989, 2.126), (.418, 2.306), (.094, 2.365))),
    'joban': (((.255, 2.126), (-.303, 2.234), (-.603, 2.269)),
              ((.989, 2.126), (.437, 2.218), (.128, 2.251))),
    'tozai': (((.426, 2.116), (-.137, 2.233), (-.448, 2.271)),
              ((1.093, 2.116), (.566, 2.236), (.224, 2.282))),
    'kinkou': (((.296, 2.086), (-.354, 2.298), (-.697, 2.309)),
               ((1.020, 2.086), (.368, 2.316), (.022, 2.331))),
    '209': (((.318, 2.084), (-.352, 2.270), (-.663, 2.305)),
            ((1.038, 2.084), (.401, 2.275), (.083, 2.325))),
}


def _split(poly, distance):
    inner, outer = [], []
    a = poly[-1]
    for b in poly:
        da, db = distance(a), distance(b)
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


def _subtract(poly, rect, taper=0.):
    x0, x1, y0, y1 = rect
    planes = (lambda p: p[1]-y0, lambda p: y1-p[1],
              lambda p: p[0]-x0+taper*(y1-p[1]), lambda p: x1-p[0]+taper*(y1-p[1]))
    for distance in planes:
        if all(distance(p) <= 0 for p in poly):
            yield poly
            return
    for distance in planes:
        outer, poly = _split(poly, distance)
        if len(outer) >= 3:
            yield outer
        if len(poly) < 3:
            break


POCKET_TAPER = .78  # widening per metre of depth below the 209 moulding, j28


class Apertures:
    def __init__(self, part, shape):
        self.part = part
        self.pocket = (-.326, .326, .936, 1.131 if shape == 'tozai' else 1.107)
        self.rects = (*LIGHTS[shape], self.pocket)
        self.taper = POCKET_TAPER if shape == '209' else 0.

    def face_uv(self, pts, mat, uvs, **kwargs):
        if not mat.endswith(('_face', '_under')):
            return self.part.face_uv(pts, mat, uvs, **kwargs)
        polys = [[(*p, *uv) for p, uv in zip(pts, uvs)]]
        for rect in self.rects:
            slope = self.taper if rect is self.pocket else 0.
            polys = [result for poly in polys for result in _subtract(poly, rect, slope)]
        for poly in polys:
            self.part.face_uv([p[:3] for p in poly], mat, [p[3:] for p in poly], **kwargs)


def materials(m, prefix):
    glass = m.add(prefix+'cab_glass', '#1d4349', roughness=.092)
    glass.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .343
    glass.surface_render_method = 'BLENDED'
    glass.use_backface_culling = True
    cover = m.add(prefix+'cover', '#798e9a', roughness=.058)
    cover.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .128
    cover.surface_render_method = 'BLENDED'
    cover.use_backface_culling = True
    # Light mineral-grey partition and the roll-up screen, seen through tinted glass.
    m.add(prefix+'cab_panel', '#969d9d', metallic=.08, roughness=.57)


class _Collect:
    """stands in for a UVPart: records the faces (game-frame points, texture coordinates) of one material"""

    def __init__(self, mat):
        self.mat, self.faces = mat, []

    def face_uv(self, pts, mat, uvs, smooth=True, out=None):
        if mat == self.mat:
            self.faces.append((pts, uvs))


def raster_x(body, x, mat):
    """X (h, w) with every texel inside a face of the cab end's face texture set to that point's head-on x"""
    col = _Collect(mat)
    body.cab_end(col)
    h, w = x.shape
    X = x.copy()
    for pts, uvs in col.faces:
        tris = [(0, 1, 2)] + ([(0, 2, 3)] if len(pts) == 4 else [])
        for a, b, c in tris:
            P_ = np.array([(uvs[k][0] * w - 0.5, uvs[k][1] * h - 0.5) for k in (a, b, c)])
            xs = np.array([pts[k][0] for k in (a, b, c)])
            i0, i1 = int(np.floor(P_[:, 0].min())), int(np.ceil(P_[:, 0].max()))
            j0, j1 = int(np.floor(P_[:, 1].min())), int(np.ceil(P_[:, 1].max()))
            i0, j0 = max(i0, 0), max(j0, 0)
            i1, j1 = min(i1, w - 1), min(j1, h - 1)
            if i1 < i0 or j1 < j0:
                continue
            gi, gj = np.meshgrid(np.arange(i0, i1 + 1), np.arange(j0, j1 + 1))
            (x0, y0), (x1, y1), (x2, y2) = P_
            den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(den) < 1e-9:
                continue
            l0 = ((y1 - y2) * (gi - x2) + (x2 - x1) * (gj - y2)) / den
            l1 = ((y2 - y0) * (gi - x2) + (x0 - x2) * (gj - y2)) / den
            l2 = 1 - l0 - l1
            m = (l0 >= -1e-3) & (l1 >= -1e-3) & (l2 >= -1e-3)
            X[gj[m], gi[m]] = (l0 * xs[0] + l1 * xs[1] + l2 * xs[2])[m]
    return X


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
LOWER = (.30, .74, 2.61, 2.81)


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
    bg, fg = ((.038, .31, .25), (.87, .95, .90)) if short else ((.79, .86, .76), (.042, .068, .048))
    stencil(cv, CARD, '52' if short else 'C619', bg, fg)


def stencil(cv, area, letters, bg, fg):
    pattern = {
        'B': ('1110', '1001', '1001', '1110', '1001', '1001', '1110'),
        'C': ('0111', '1000', '1000', '1000', '1000', '1000', '0111'),
        '6': ('0111', '1000', '1000', '1110', '1001', '1001', '0110'),
        '1': ('0010', '0110', '1010', '0010', '0010', '0010', '0111'),
        '9': ('0110', '1001', '1001', '0111', '0001', '0001', '1110'),
        '5': ('1111', '1000', '1000', '1110', '0001', '0001', '1110'),
        '2': ('0110', '1001', '0001', '0010', '0100', '1000', '1111'),
    }
    u, v = cv.U[0], cv.V[:, 0]
    x0, x1, y0, y1 = area
    x = np.where((u >= x0-.012) & (u < x1+.012))[0]
    y = np.where((v >= y0-.012) & (v < y1+.012))[0]
    rect = np.s_[y[0]:y[-1]+1, x[0]:x[-1]+1]
    cv.rough[rect], cv.metal[rect] = .39, 0.
    u = ((u[x]-(x0+x1)/2)/.021+len(letters)*2.5-.5).astype(np.float32)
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
        self.livery = bd.LIVERY['signs'] if shape == 'low' else None

    def point(self, x, y, d):
        bd = self.bd
        r = bd.corner_radius(y)
        edge = bd.HW if self.shape == '209' else bd.side_x(y)
        off = max(0., abs(x)-edge+r)
        sag = r-math.sqrt(max(0., r*r-off*off))
        return (x, y, bd.face_z(x, y)-sag+d)

    def box(self, mat, x0, x1, y0, y1, z0, z1, bevel=0.):
        self.part.box(self.p+mat, x0, x1, y0, y1, z0, z1, bevel=bevel, segments=1)

    def panel(self, mat, rect, d, uv=None, *, nx=6, ny=1):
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
        nx, ny = 2*math.ceil((x1-x0)/.148), 7

        def widths(a, b):
            # Conserve the triangle count, concentrating the strips in
            # the tight quarter rounds beside the corner posts.
            return [(a+b)/2 + (b-a)/2*(.47*t+.53*math.sin(t*math.pi/2)) for t in seq(-1., 1., nx)]

        def border(o, d):
            a, b, c, e = x0-o, x1+o, y0-o, y1+o
            return [[self.point(x, c, d) for x in widths(a, b)],
                    [self.point(b, y, d) for y in seq(c, e, ny)],
                    [self.point(x, e, d) for x in widths(b, a)],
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
                row = [self.point(x, y, d) for x in widths(x0, x1)]
                if prev:
                    # Force the same diagonal on both sides. Reversing
                    # the winding of a non-planar quad can flip its split
                    # on export and the two surfaces cease to be parallel.
                    for i in range(1, len(row)):
                        a, b, c, e = prev[i-1], prev[i], row[i], row[i-1]
                        sheet(self.part, [a, b, c], self.p+'cab_glass', (0, 0, sign))
                        sheet(self.part, [a, c, e], self.p+'cab_glass', (0, 0, sign))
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
        box('black', left-.003, right+.003, 3.171, 3.20, back, 9.482)
        box('under', left-.032, right+.032, 1.96, 2.01, back, 9.553)
        for side in (-1, 1):
            scale = 1.311 if wide else 1.268
            box('under', *sorted((side*scale, side*(scale+.040))), 1.7, 3.18, back, 9.466)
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
        if self.livery in ('sobu', 'joban'):
            # j04 to j06 have white letters on the bottom left too.
            self.insert(in_box(-1.119, 2.289, .210, .085), LOWER, -.024)
        if shape == 'tozai':
            x0, x1 = LIGHTS[shape][0][:2]
            box('cab_panel', x0-.006, x1+.015, 2.86, 3.037, 9.424, 9.435)
            box('black', -.555, -.494, 1.953, 3.192, 9.486, 9.662, .014)
        for x in (-1.234, 1.234):
            box('black', x-.021, x+.021, sill-.03, crown+.010, 9.572, 9.614)

    def front(self, boxes):
        self.gasket()
        for rect in LIGHTS[self.shape]:
            self.pane(rect)
        self.cabin()
        self.fittings()
        self.lamps()
        for key, cx, cy, w, h in self.bd.LEDS:
            if key in boxes:
                self.panel('black', in_box(cx, cy, w+.027, h+.022), .0035, nx=10)
                self.panel('led', in_box(cx, cy, w, h), .006, boxes[key], nx=10)

    def wiper(self, pivot, arm, tip):
        """Parked position. Two links pin to the middle of a sprung blade.
        The rubber strip returns to the glass while the arm clears it.
        """
        part, p, point = self.part, self.p, self.point
        px, py = pivot
        ax, ay = arm
        tx, ty = tip

        def stud(x, y, r, z, h, mat, steps=12):
            part.cylinder(p+mat, point(x, y, z), r, h, axis='z', segments=steps)

        stud(px, py, .031, .012, .026, 'black', 16)
        stud(px, py, .020, .036, .036, 'frame')
        stud(px, py, .013, .057, .008, 'sill', 6)
        stud(px, py, .008, .062, .005, 'frame', 6)
        stud(ax, ay, .012, .039, .031, 'black')
        stud(ax, ay, .006, .055, .004, 'jamb', 6)

        def link(t, d, y=0):
            return point(px+(ax-px)*t, py+(ay-py)*t+y, d)

        for t, u, w, h in ((0, .126, .027, .027), (.12, .394, .021, .021),
                           (.39, .955, .011, .014), (.95, 1., .013, .019)):
            part.beam(p+'black', link(t, .047), link(u, .047), w, h)
        part.beam(p+'frame', link(.126, .058, .001), link(.386, .058, .001), .004, .010)
        part.beam(p+'black', link(.237, .038, -.009), link(.958, .038, -.010), .006, .005)
        stud(*link(.124, .045)[:2], .013, .049, .025, 'frame')

        def blade(t, z):
            return point(ax+(ax-tx)*t, ay+(ay-ty)*t, z)

        for sign in (-1, 1):
            def lay(u, v, d, e, w, h, material):
                part.beam(p+material, blade(sign*u, d), blade(sign*v, e), w, h)

            for i in range(4):
                lay(i/4, (i+1)/4, .014, .014, .013, .010, 'black')
            lay(.0, .54, .031, .022, .012, .012, 'frame')
            lay(.54, .77, .022, .017, .009, .009, 'black')
            for t in (.15, .54, .77):
                stud(*blade(t*sign, .021)[:2], .006, .022, .014, 'frame', 8)
            lay(.10, .87, .020, .018, .004, .005, 'frame')

    def fittings(self):
        shape, p, part, point = self.shape, self.p, self.part, self.point
        # Driving cab is on the observer's right. The small third shaft is
        # a washer jet, set a little away from the arm attachment.
        arms = WIPERS[self.livery or shape]
        for spec in arms:
            self.wiper(*spec)
        (px, py), *_ = arms[0]
        off = .120 if shape == 'tozai' else .198
        for r, d, h, mat in ((.017, .010, .022, 'black'), (.009, .022, .008, 'sill')):
            part.cylinder(p+mat, point(px+off, py, d), r, h, axis='z', segments=10)
        part.beam(p+'black', point(px+off, py, .026), point(px+off+.070, py-.031, .032), .008, .009)
        # Bottom demister rail with pressed flange and two end fixings.
        x0, x1, y0, _ = LIGHTS[shape][-1]
        y = 2.009 if shape == 'low' else 2.031 if shape == 'tozai' else 2.002
        for left, right in ((x0+.047, x1-.047), *(((-1.183, -.657),) if shape == 'tozai' else ())):
            for dy, d, h, mat in ((.0, .008, .024, 'black'), (.009, .011, .007, 'frame')):
                self.panel(mat, (left, right, y+dy-h/2, y+dy+h/2), d, nx=22)
            for x in (left+.012, right-.012):
                part.cylinder(p+'steel', point(x, y, .012), .007, .009, axis='z', segments=8)
        if shape == 'tozai':
            self.door()

    def door(self):
        """Distinct frame on the left rather than a seam in the glass.
        Outer and inner edges stand proud even below the mask."""
        x0, x1 = -1.288, -.549
        for x in (x0, x1):
            for dx, depth, width, mat in ((0., .006, .016, 'black'), (-.009, .007, .004, 'sill')):
                self.panel(mat, (x+dx-width/2, x+dx+width/2, 1.177, 1.810), depth, nx=1, ny=8)
        for a, b, d, mat in ((-.573, -.485, .009, 'black'), (-.564, -.555, .016, 'frame'),
                              (-.493, -.475, .013, 'under')):
            self.panel(mat, (a, b, 1.768, 3.529), d, nx=2, ny=13)
        self.panel('black', (x0, x1, 1.167, 1.181), .008, nx=12)
        self.panel('frame', (x0, x1, 1.179, 1.185), .011, nx=12)
        self.panel('black', (x0+.014, x1, 3.038, 3.110), .012, nx=12)
        self.panel('frame', (x0+.014, x1, 3.089, 3.103), .018, nx=12)
        self.panel('frame', (-1.236, -.602, 2.180, 2.194), .017, nx=12)
        for x in (-1.22, -.597, -.446, .932):
            self.part.cylinder(self.p+'sill', self.point(x, 1.874, .006), .006, .010, axis='z', segments=8)

    def rim(self, cx, cy, width, height, radius, profile, *, circle=False, steps=4, cap=None):
        """A component stamped out of the same doubly curved face sheet.
        Each successive ring can roll forward or return into the housing.
        """
        def contour(inset, lift):
            if circle:
                return [self.point(cx+(radius-inset)*math.cos(t),
                                   cy+(radius-inset)*math.sin(t), lift)
                        for t in seq(0, math.tau, 24)[:-1]]
            corners = ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270))
            row = []
            r = max(.002, radius-inset)
            for sx, sy, start in corners:
                x = cx+sx*(width/2-inset-r)
                y = cy+sy*(height/2-inset-r)
                for t in seq(start, start+90, steps):
                    angle = math.radians(t)
                    row.append(self.point(x+r*math.cos(angle), y+r*math.sin(angle), lift))
                if sy == sx:
                    row.extend(self.point(a, y+sy*r, lift) for a in seq(x, 2*cx-x, 5)[1:-1])
            return row

        a = None
        for inset, lift, mat in profile:
            b = contour(inset, lift)
            if a is not None:
                for i, curr in enumerate(a):
                    x, y = ((curr[j]+a[i-1][j])/2-c for j, c in enumerate((cx, cy)))
                    side = (lift-last)/max(.0001, abs(inset-previous))
                    size = max(.001, math.hypot(x, y))
                    sheet(self.part, [a[i-1], curr, b[i], b[i-1]],
                          self.p+mat, (x/size*side, y/size*side, 1), smooth=True)
            a, previous, last = b, inset, lift
        if cap:
            mat, lift = cap
            # Ease the lens towards its optical centre. A triangle fan
            # all the way out to the flange gives a spurious X reflection.
            if mat in ('head', 'lamp', 'tail', 'cover'):
                outer = a
                for scale in (.90, .72, .49, .26):
                    d = lift + (last-lift)*scale**3
                    row = [self.point(cx+(x-cx)*scale, cy+(y-cy)*scale, d) for x, y, _ in outer]
                    joint(self.part, a, row, self.p+mat)
                    a = row
            c = self.point(cx, cy, lift)
            for i in range(len(a)):
                sheet(self.part, [a[i-1], a[i], c], self.p+mat)

    def optic(self, x, y, w, h, head, circle=False):
        material = ('head' if self.shape == '209' else 'lamp') if head else 'tail'
        # Draw the reflector and each lens at the bottom of the bezel.
        # The front glass is a second surface, independent of the pigment.
        r = w/2 if circle else .024 if head else .013
        surround = 'chrome' if head or self.shape == 'kinkou' else 'frame'
        self.rim(x, y, w, h, r, (
            (-.013, .0025, None), (-.012, .016, 'black'),
            (-.004, .017, surround), (.0, .008, 'frame'),
            (.008, .011, material), (.021, .014, material),
        ), circle=circle, cap=(material, .0165))
        if circle:
            self.rim(x, y, .144, .144, .072, (
                (.0, -.001, None), (.004, .013, 'frame'), (.011, .017, 'black'),
                (.017, .016, 'chrome'), (.018, .005, 'black'),
            ), circle=True)
            self.rim(x, y, .124, .124, .062,
                     ((0., .018, None), (.008, .021, 'cover')),
                     circle=True, cap=('cover', .025))
            return
        for sign in (-1, 1):
            a, b = x+sign*(w/2+.007), y-h/2
            self.part.beam(self.p+'sill', self.point(a, b+.019, .018),
                           self.point(a, b+h-.019, .018), .0025, .0035)
        # Pressed ribs on the outer face of the reflector break up its
        # daylight reflection. Leave a clear border inside the bezel.
        hw, hh = w/2-.024, h/2-.024
        count = 12 if head else 16
        previous = None
        for i, a in enumerate(seq(-hw, hw, count*2)):
            depth = .0183 if i % 2 else .0168
            row = [self.point(x+a, y+b, depth-.0014*(b/hh)**2)
                   for b in (-hh, 0., hh)]
            if previous:
                joint(self.part, previous, row, self.p+material, smooth=False, closed=False)
            previous = row
        # End marks above and below the fluted part.
        for edge in (-1, 1):
            for i in range(5):
                a = x+(i-2)*.017
                b = y+edge*(h/2-.010)
                # The stamped 8 x 2 mm ticks need only their outer face.
                sheet(self.part, [self.point(a+u,b+v,.013) for u,v in
                      ((-.004,-.001), (.004,-.001), (.004,.001), (-.004,.001))], self.p+'sill')

    def lamps(self):
        """Twin rectangular lights at waist level, except for the
        suburban cab with high-mounted round main-beams."""
        part, p, point = self.part, self.p, self.point
        high = self.shape == 'kinkou'
        if self.shape == 'tozai':
            ux, uy, uw, uh, r = self.bd.LAMP_UNIT
        else:
            x0, x1, y0, y1 = self.bd.LAMP_UNIT
            ux, uy, uw, uh = (x0+x1)/2, (y0+y1)/2, x1-x0, y1-y0
            r = .029
        for sign in (-1, 1):
            x, y = sign*ux, uy
            self.rim(x, y, uw, uh, r, (
                (.000, -.005, None), (.004, .018, 'black'), (.009, .024, 'frame'),
                (.019, .025, 'black'), (.022, .027, 'frame'), (.028, .027, 'black'),
                (.036, .002, 'frame'),
            ), cap=('black', .003))
            for dx in (-1, 1):
                for dy in (-1, 1):
                    a = x + dx*(uw/2-.014)
                    b = y + dy*(uh/2-.044)
                    for radius, depth, h, material in ((.0078, .025, .005, 'jamb'),
                                                       (.0039, .028, .003, 'black')):
                        part.cylinder(p+material, point(a, b, depth), radius, h, axis='z', segments=8)
            if high:
                hx, hy, d = self.bd.HEAD
                self.optic(sign*hx, hy, d, d, True, circle=True)
                self.rim(x, y, .453, .168, .014, (
                    (0., .005, None), (.007, .012, 'sill'),
                    (.013, .008, 'chrome'), (.018, .0055, 'jamb'),
                ), cap=('frame', .006))
            else:
                hx, hy, w, h = self.bd.HEAD
                self.optic(sign*hx, hy, w, h, True)
            tx, ty, w, h = self.bd.TAIL
            self.optic(sign*tx, ty, w, h, False)
            self.rim(x, y, uw, uh, r,
                     ((.026, .025, None), (.037, .026, 'cover')),
                     cap=('cover', .028))

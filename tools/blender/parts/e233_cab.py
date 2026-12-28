"""Sculpted E233 cab. All dimensions in metres in train_kit coordinates.
The glass, cheeks and upper fairing share their perimeter stations.
Fit and independent checks in fitdata/e233. The cross-car crown,
internal equipment, section radii and hidden surfaces are estimates.
"""
import math

from mathutils import Vector

import e231_roof as RF
from coupler_n1000 import _Piece, _emit
from tobu30000_body import _rr_outline

HALF = 13
CORNER = 8
NECK = 4
TOP = 3.306
THROAT = 1.085
GLASS = .013
SCREEN = (2.015, 2.127, 2.36, 2.57, 2.79, 2.983, 3.145)
LOWER = (.924, .99, 1.045, 1.064, 1.078, THROAT, 1.13,
         1.143, 1.156, 1.165, 1.173, 1.214, 1.25, 1.32, 1.42, 1.54, 1.68, 1.80)
# Front edge of the folded valance. Its lip projects in front of the
# nominal body end, but remains behind the air ports of the coupler.
SECTION = (
    (.924, 9.855), (.99, 9.868), (1.085, 9.879), (1.13, 9.883), (1.143, 9.900),
    (1.156, 9.916), (1.165, 9.917), (1.173, 9.913), (1.19, 9.888),
    (1.214, 9.855), (1.25, 9.839), (1.32, 9.835), (1.42, 9.838),
    (1.68, 9.840), (1.80, 9.839), (1.93, 9.836), (2.015, 9.830),
)


def materials(m):
    glass = m.add('e3_cab_glass', '#17343b', roughness=.088)
    glass.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .40
    glass.surface_render_method = 'BLENDED'
    glass.use_backface_culling = True
    m.add('e3_desk', '#43535e', metallic=.13, roughness=.42)


def span(y):
    return 1.121 + .119*max(0., y-1.42)


def interp(table, y):
    for (a, p), (b, q) in zip(table, table[1:]):
        if y <= b:
            return p + (q-p)*(y-a)/(b-a)
    return table[-1][1]


def front(x, y):
    d = y-2.015
    centre = 9.830 - d*(.139+.045*d) if d > 0 else interp(SECTION, y)
    return centre - .016*x*x


def point(x, y, lift=0.):
    return x, y, front(x, y) + lift


def sheet(part, pts, mat, out=(0, 0, 1), smooth=False, uv=None):
    # The ribs of the upper return meet at a single node at the cantrail.
    poly = []
    for p in pts:
        if not poly or math.dist(poly[-1], p) > .00001:
            poly.append(p)
    if len(poly) > 2 and math.dist(poly[-1], poly[0]) < .00001:
        poly.pop()
    if len(poly) >= 3:
        uvs = [uv(*p) for p in poly] if uv else [(0, 0)] * len(poly)
        part.face_uv(poly, mat, uvs, smooth=smooth, out=out)


def strip(part, a, b, mat, out=(0, 0, 1), smooth=True, uv=None, closed=False):
    assert len(a) == len(b)
    for i in range(0 if closed else 1, len(a)):
        sheet(part, [a[i-1], a[i], b[i], b[i-1]], mat, out, smooth, uv)


def arch(u, inset=0., lift=0.):
    y = 3.516 - .175*u*u - .035*u**4 - inset
    return point(u*(span(TOP)-inset), y, lift)


def corner(y, k, s, half_width, join):
    # Cubic quarter section tangent to the shallow crown of the front
    # and to the stainless sheet. The width available for the corner
    # varies by a factor of two from the waist to the headlight plane.
    x0, x3 = span(y), half_width(max(.99, y))
    z0 = front(x0, y)
    x1 = x0 + .582*(x3-x0)
    z1 = z0 - .032*x0*(x1-x0)
    z2 = join + .72*(z0-join)
    t = k/CORNER
    a = 1-t
    x = a*a*a*x0 + 3*a*a*t*x1 + t*t*(3*a+t)*x3
    z = a*a*a*z0 + 3*a*a*t*z1 + 3*a*t*t*z2 + t*t*t*join
    return s*x, y, z


def upper(part, bd, end_row, uv):
    # Resample each facet separately so the rear cut retains every point
    # on the existing roof, including the gutter and the changed crown.
    rear = [(x, RF.roof_profile_y(x) if y > 3.42 else y, bd.CAB_JOIN)
            for x, y, *_ in reversed(bd.half_profile(0.)) if y >= TOP-1e-6]
    j = min(range(len(rear)), key=lambda i: abs(rear[i][0] - span(TOP)))

    def subdivide(points, count):
        n = len(points)-1
        assert count >= n
        return [tuple(x+(y-x)*i/m for x, y in zip(a, b))
                for k, (a, b) in enumerate(zip(points, points[1:]))
                for m in [count//n + int(k < count % n)] for i in range(m)]

    back = subdivide(rear[:j+1], HALF) + subdivide(rear[j:], CORNER) + [rear[-1]]
    for s in (-1, 1):
        start = [arch(s*i/HALF) for i in range(HALF)] + end_row[s]

        def row(t):
            c = math.cos(t*math.pi*.5)
            v = math.sin(t*math.pi*.5)
            return [(x+(s*xb-x)*v, y+(yb-y)*v,
                     z+(zb-z)*(1-c+.092*v*c))
                    for (x, y, z), (xb, yb, zb) in zip(start, back)]

        top = start
        for t in (.081, .18, .31, .46, .61, .77, .91, 1.):
            nxt = row(t)
            for k in range(len(nxt)-1):
                pts = [top[k], top[k+1], nxt[k+1], nxt[k]]
                # Keep this black return in the texture instead of inheriting
                # the stainless roof film over the headlight hood.
                if k < HALF and t >= .91:
                    sheet(part, pts, 'e3_roof', (s*.1, 1, .3), True)
                else:
                    def colour(x, y, z):
                        return uv(0 if k < HALF else 1.55, 3.59, z)
                    sheet(part, pts, 'e3_face', (s*.68, .85, 1), True, colour)
            top = nxt


def outer(part, bd, variant):
    """Build after form_roof. Do not lower the formed brow a second time."""
    def uv(x, y, z):
        u0, u1, v0, v1 = bd.Body.FACE_UV
        return (x-u0)/(u1-u0), (y-v0)/(v1-v0)

    def profile(y):
        cut = interp([(.924, .402), (1.045, .369), (1.064, .361),
                      (1.078, .347), (THROAT, .323)], y)
        if y > THROAT:
            cut = span(y)*NECK/HALF
        return [point(i*cut/NECK if i <= NECK else cut+(span(y)-cut)*(i-NECK)/(HALF-NECK), y)
                for i in range(HALF+1)]

    seam = {}
    for s in (-1, 1):
        row, cheek = None, None
        back = []
        for y in (*LOWER, *SCREEN, TOP):
            side = [corner(y, k, s, bd.side_x, bd.CAB_JOIN) for k in range(CORNER+1)]
            if y <= SCREEN[0]:
                panel = [(s*x, yy, z) for x, yy, z in profile(y)]
                if row is not None:
                    first = NECK if y <= THROAT else 0
                    strip(part, row[first:], panel[first:], 'e3_face', uv=uv)
                    if first:
                        a, b = row[first], panel[first]
                        strip(part, [a, b], [(x, h, 9.428) for x, h, _ in (a, b)],
                              'e3_under', (-s, .15, 0), False)
                else:
                    bottom = panel[NECK:] + side[1:]
                if y == THROAT:
                    returns = [(x, h, 9.428) for x, h, _ in panel[:NECK+1]]
                    strip(part, panel[:NECK+1], returns, 'e3_under', (0, -1, 0), False)
                    strip(part, returns, [(x, .936, z) for x, h, z in returns],
                          'e3_under', (0, 0, 1), False)
                row = panel
            if cheek is not None:
                for k in range(CORNER):
                    if variant != 'chuo' and 2 <= k < 4 and y <= 1.064:
                        continue
                    pts = [cheek[k], cheek[k+1], side[k+1], side[k]]
                    def pillar(x, h, z):
                        return uv(x if h <= 1.80 else s*1.55, h, z)
                    sheet(part, pts, 'e3_face', (s, 0, 1), True, pillar)
            if variant != 'chuo' and y <= 1.064:
                back.append(side[2:5])
            cheek = side

        seam[s] = cheek
        if back:
            # Return into the two corner boxes. Later retrofits on some
            # Chuo units are absent on T35 in p00.
            inner = [[(x-s*.012, h, z-.045) for x, h, z in line] for line in back]
            for a, b in zip(inner, inner[1:]):
                strip(part, a, b, 'e3_face', (s, 0, 1), False, lambda *p: uv(s*1.55, 2.13, 0))
            for i in (0, -1):
                strip(part, [v[i] for v in back], [v[i] for v in inner], 'e3_frame',
                      (s if not i else -s, 0, -1 if not i else 1), False)
                strip(part, back[i], inner[i], 'e3_frame', (0, 1 if not i else -1, 0), False)
        # Fold under the valance to the floor. The central slot is open
        # along the underside as well as through the outer surface.
        root = [(x, .99, bd.CAB_JOIN) for x, y, z in bottom]
        strip(part, bottom, root, 'e3_under', (0, -1, 0), False)
        sheet(part, [bottom[0], root[0], (.402*s, .924, 9.428)], 'e3_under', (-s, 0, 0))
        # Narrow visible joint between FRP and steel along the cantrail.
        part.box('e3_sill', *sorted((s*1.472, s*1.477)), 1.806, 3.265, bd.CAB_JOIN-.002, bd.CAB_JOIN+.004)
    upper(part, bd, seam, uv)


def glazing(part):
    # A full-width sheet. Two backface-culled surfaces with a continuous
    # return behind the lip of the compression seal.
    def grid(inset, lift):
        def row(y):
            return [point(u*(span(y)-inset), y, lift) for u in us]
        us = [i/HALF for i in range(-HALF, HALF+1)]
        return [row(SCREEN[0]+inset), *[row(y) for y in SCREEN[1:]],
                [arch(u, inset, lift) for u in us]]

    def perimeter(rows):
        return (rows[0][:-1] + [r[-1] for r in rows[:-1]] +
                rows[-1][:0:-1] + [r[0] for r in rows[:0:-1]])

    rim = perimeter(grid(0., 0.))
    for inset, shift in ((.003, .004), (.011, .004), (.016, -.002)):
        line = perimeter(grid(inset, shift))
        strip(part, rim, line, 'e3_black', closed=True)
        rim = line
    # Fold the inner edge back into the gasket. This barrier belongs to
    # the same node as the lip and covers rays from a grazing angle.
    return_edge = perimeter(grid(.015, -.023))
    for k in range(len(rim)):
        x, y, _ = rim[k]
        sheet(part, [rim[k-1], rim[k], return_edge[k], return_edge[k-1]],
              'e3_black', (-x, 2.78-y, 0))
    # Opaque material and glazing go to different nodes. The two meshes
    # quantise in different frames. Insert 5 mm under the black lip to
    # cover their relative error in every packed variant.
    outer = grid(.011, -.002)
    inner = grid(.011, -.002-GLASS)
    for rows, d in [(outer, 1), (inner, -1)]:
        for a, b in zip(rows, rows[1:]):
            strip(part, a, b, 'e3_cab_glass', (0, .2*d, d))

    a, b = perimeter(outer), perimeter(inner)
    for k in range(len(a)):
        x, y, z = a[k]
        out = (x, y-2.78, 0)
        sheet(part, [a[k-1], a[k], b[k], b[k-1]], 'e3_cab_glass', out)
        foot = [(xx*1.005, yy+.017*(yy-2.78), zz-.085) for xx, yy, zz in (b[k], b[k-1])]
        sheet(part, [b[k-1], b[k], *foot], 'e3_black', (-x, 2.78-y, 0))

    # Projection of the unglazed wiper drive fascia over the bottom seal.
    def rail(y, lift):
        w = 1.14 if y <= 2.033 else span(y)-.011
        return [point(w*i/8, y, lift) for i in range(-8, 9)]
    prev = rail(1.998, -.002)
    for y, lift, mat in [(2.004, .016, 'e3_black'), (2.026, .016, 'e3_black'),
                         (2.033, .006, 'e3_frame'), (2.094, .006, 'e3_black'),
                         (2.117, .002, 'e3_frame'), (2.119, -.005, 'e3_frame')]:
        row = rail(y, lift)
        strip(part, prev, row, mat, (0, 0 if y < 2.03 else .5, 1))
        prev = row


def panel(part, rect, depth, mat, uv=None, steps=10):
    x0, x1, y0, y1 = rect
    def layer(y):
        return [point(x0+(x1-x0)*i/steps, y, -depth) for i in range(steps+1)]
    strip(part, layer(y0), layer(y1), mat, uv=uv)


def lamp(part, s):
    """One flared lens and one separate red honeycomb per side. Recesses
    in the upper black panel have their own sides and closed rear walls.
    """
    cx, cy = s*.940, 3.320
    def ring(radius, depth):
        return [point(cx+radius*math.cos(k*math.pi/12),
                      cy+radius*math.sin(k*math.pi/12), -depth) for k in range(24)]
    old = ring(.084, .127)
    for r, d, mat in ((.082, .036, 'e3_black'),
                      (.074, .034, 'e3_black'), (.069, .039, 'e3_steel'),
                      (.065, .048, 'e3_chrome'), (.051, .041, 'e3_head'),
                      (.021, .033, 'e3_head')):
        row = ring(r, d)
        strip(part, old, row, mat, closed=True)
        old = row
    sheet(part, old, 'e3_head', smooth=True)

    cx, cy = s*.697, 3.325
    def tail(w, h, r, d):
        return [point(x, y, -d) for x, y in
                _rr_outline(cx-w, cx+w, cy-h, cy+h, r, seg=2)]
    old = tail(.063, .082, .011, .134)
    for w, h, r, d, mat in ((.063, .082, .011, .046, 'e3_frame'),
                            (.059, .078, .009, .039, 'e3_black'),
                            (.051, .070, .005, .038, 'e3_black'),
                            (.050, .069, .004, .044, 'e3_sidelamp')):
        row = tail(w, h, r, d)
        strip(part, old, row, mat, closed=True)
        old = row
    sheet(part, old, 'e3_sidelamp')
    for i in range(4):
        for j in range(6):
            x, y = cx+(i-1.5)*.0245, cy+(j-2.5)*.0224
            a = [point(x+.011*math.cos(k*math.pi/3), y+.011*math.sin(k*math.pi/3), -.041)
                 for k in range(6)]
            sheet(part, a, 'e3_tail')


def lightbox(part, boxes, variant):
    def sign(key, x0, x1, y0, y1):
        if key in boxes:
            u, v, a, b = boxes[key]
            def texture(x, y, z):
                return u+(a-u)*(x-x0)/(x1-x0), v+(b-v)*(y-y0)/(y1-y0)
            panel(part, (x0, x1, y0, y1), .034, 'e3_led', texture)
    # Blackout below and above the clear view. Follow the glass into
    # the far corners rather than letting a flat box cut through it.
    panel(part, (-1.234, 1.234, 2.011, 2.360), .046, 'e3_black')
    part.box('e3_under', -1.243, 1.243, 2.305, 2.358, 9.437, 9.638)
    for s in (-1, 1):
        xs = [0, .204, .41, .619, .783, .845, 1.034, 1.165, 1.275, 1.351]
        above = [arch(s*min(1., x/span(TOP)), 0., -.046) for x in xs]
        base = [point(s*x, 3.145, -.046) for x in xs]
        lo = [point(s*x, 3.226, -.046) for x in xs]
        hi = [point(s*x, min(3.411, y-.010), -.046) for x, (a, y, b) in zip(xs, above)]
        strip(part, base, lo, 'e3_black')
        strip(part, hi, above, 'e3_black')
        for j in range(len(xs)-1):
            aperture = (lo[j], lo[j+1], hi[j+1], hi[j])
            if j in (3, 5):
                well = [(x, y, z-.095) for x, y, z in aperture]
                for i, out in enumerate(((s, 0, 0), (0, 1, 0), (-s, 0, 0), (0, -1, 0))):
                    sheet(part, [aperture[i-1], aperture[i], well[i], well[i-1]], 'e3_under', out)
                sheet(part, well, 'e3_black')
            else:
                sheet(part, aperture, 'e3_black', smooth=True)
        lamp(part, s)

    if variant == 'chuo':
        sign('led_run', -.594, -.245, 3.248, 3.394)
        sign('led_front', -.226, .593, 3.216, 3.407)
    else:
        sign('led_front', -.595, .595, 3.208, 3.410)
        sign('led_run', -1.125, -.676, 2.153, 2.291)
    # Blue tint at the top and hood cast over the driver's console.
    panel(part, (-1.287, 1.287, 3.075, 3.154), .052, 'e3_face',
          lambda *args: (.5, (3.09-.89)/(3.70-.89)))
    part.box('e3_black', -1.354, 1.354, 3.135, 3.274, 9.152, 9.487)


def card(part, fleet):
    # The set code is a small card within the lower corner, independent
    # of the brighter running number (and of the destination display).
    part.box('e3_under', -1.174, -.845, 2.351, 2.498, 9.607, 9.656, .008, 1)
    part.box('e3_black', -1.161, -.858, 2.362, 2.486, 9.648, 9.658)
    paths = {
        'T': [[(0, 1), (1, 1)], [(.5, 1), (.5, 0)]],
        'F': [[(1, 1), (0, 1), (0, 0)], [(0, .53), (.83, .53)]],
        '1': [[(.19, .79), (.5, 1), (.5, 0)]],
        '3': [[(0, 1), (.93, 1), (.45, .60), (.78, .57), (1, .41),
               (1, .20), (.76, 0), (.26, 0), (0, .14)]],
        '4': [[(.74, 0), (.74, 1), (0, .32), (1, .32)]],
        '5': [[(1, 1), (.12, 1), (.04, .57), (.68, .59),
               (.97, .44), (1, .23), (.79, .04), (.26, 0), (0, .17)]],
        '9': [[(.13, 0), (.60, .04), (.92, .32), (.95, .72), (.78, .96), (.46, 1),
               (.14, .95), (0, .74), (.06, .56), (.39, .44), (.70, .47), (.95, .61)]],
    }
    for i, char in enumerate(fleet):
        for path in paths[char]:
            pts = [(-1.106+i*.073+.050*x, 2.382+.084*y, 9.661) for x, y in path]
            for a, b in zip(pts, pts[1:]):
                d = Vector(b)-Vector(a)
                off = Vector((d.y, -d.x, 0.)).normalized()*.0035
                sheet(part, [Vector(a)-off, Vector(b)-off, Vector(b)+off, Vector(a)+off],
                      'e3_skirt_white')


def desk(part):
    # Furnish only what can be seen through the screen. In particular
    # there is no fictitious luminous instrument panel facing out.
    def box(mat, x0, x1, y0, y1, z0, z1, bevel=0):
        part.box('e3_'+mat, x0, x1, y0, y1, z0, z1, bevel, 1)
    # Follow the tumblehome below the line colour. A full-width lower
    # partition would emerge through the stripe behind the crew door.
    box('frame', -1.47, 1.47, 1.68, 3.28, 7.124, 7.187)
    box('frame', -1.401, 1.401, 1.22, 1.68, 7.124, 7.187)
    box('desk', -.433, .433, 1.30, 3.098, 7.185, 7.227, .014)
    for x in (-.923, 0., .923):
        box('sill', x-.352, x+.352, 2.005, 2.897, 7.213, 7.238, .011)
        box('skirt_dark', x-.333, x+.333, 2.028, 2.874, 7.231, 7.247, .006)
        box('under', x-.305, x+.305, 2.050, 2.855, 7.245, 7.252)
    box('black', .38, .88, 1.75, 2.804, 8.031, 8.22, .071)
    box('skirt_dark', .409, .851, 2.162, 2.741, 8.214, 8.248, .018)
    box('under', -1.379, 1.379, 3.171, 3.278, 7.187, 9.317)
    box('desk', -.647, 1.323, 1.60, 2.468, 8.771, 9.529, .037)
    box('skirt_dark', -.568, 1.151, 2.441, 2.534, 8.848, 9.183, .022)
    box('under', -.541, 1.141, 2.411, 2.458, 9.499, 9.568)
    box('black', -.825, -.572, 2.315, 2.502, 9.365, 9.566, .015)
    part.cylinder('e3_frame', (-.705, 2.415, 9.572), .043, .018, 'z', 12)
    part.cylinder('e3_black', (-.705, 2.415, 9.585), .034, .010, 'z', 12)
    box('under', .044, .101, 2.392, 2.488, 9.520, 9.583)
    part.cylinder('e3_frame', (.073, 2.456, 9.595), .021, .026, 'z', 10)


def wipers(part):
    for x in (.190, .410, .813, .925):
        y = 2.072
        end = .037 if x == .410 else .063
        part.cylinder('e3_black', point(x, y, .008), .025, .024, 'z', 12)
        part.cylinder('e3_frame', point(x, y, .022), .021, .016, 'z', 12)
        part.cylinder('e3_black', point(x, y, (end+.021)/2), .016, end-.021, 'z', 12)
        part.cylinder('e3_frame', point(x, y, end+.002), .011, .008, 'z', 6)
    # Two swept blades rest slightly canted, the third lies against the
    # RH corner. Each spine has four feet on a curved rubber strip.
    for px, a, b, t in ((.190, (-.733, 2.313), (-.179, 2.287), .57),
                        (.813, (-.116, 2.298), (.426, 2.291), .58),
                        (.925, (1.215, 2.447), (1.270, 2.904), .243)):
        def blade(k, lift):
            x, y = (aa+(bb-aa)*k for aa, bb in zip(a, b))
            return Vector(point(x, y, lift))
        blade_set = _Piece(angle=36)
        blade_set.tube('e3_black', [blade(i/5, .002) for i in range(6)], .004, n=5)
        blade_set.tube('e3_frame', [blade(i/5, .009) for i in range(6)], .0045, n=5)
        _emit(part, blade_set)
        for p, q in ((.07, .39), (.61, .93)):
            mid = blade((p+q)/2, .019)
            for k in (p, q):
                part.beam('e3_under', blade(k, .010), mid, .006, .007)
            part.beam('e3_black', mid, blade(.5, .028), .010, .009)
            part.cylinder('e3_frame', mid, .0075, .016, 'z', 8)
        root = Vector(point(px, 2.072, .052))
        end = blade(t, .032)
        bend = root.lerp(end, .22)
        bend.z += .008
        part.beam('e3_under', root, bend, .023, .019)
        part.beam('e3_black', bend, end, .014, .011)
        part.beam('e3_frame', bend, end, .006, .014)
        part.cylinder('e3_frame', bend, .013, .020, 'z', 8)
        part.beam('e3_black', end, blade(.50, .028), .012, .012)
        part.cylinder('e3_frame', end, .011, .018, 'z', 10)


def fittings(part, boxes, variant, fleet):
    glazing(part)
    lightbox(part, boxes, variant)
    card(part, fleet)
    desk(part)
    wipers(part)
    panel(part, (-.083, .083, 1.096, 1.116), -.004, 'e3_black', steps=4)

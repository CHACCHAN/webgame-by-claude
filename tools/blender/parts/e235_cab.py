"""E235 front fittings. Dimensions estimated from fitdata/e235/survey.py, including the parked blades.
Build in the train frame. External glass is a tinted skin with an inward face and a visible laminated edge.
The cab is deliberately unoccupied. Its hidden fittings and the thicknesses are estimates.
"""
import math

from mathutils import Vector

BOTTOM, TOP = 2.166, 3.168           # cuts through the shell, underneath the moulded rubber
NOTCH = 1.100
PANE = (1.312, 2.220, 3.137)        # visible half width and bottom / top
CHEEK = (.301, .339, .355, .405)
GAUGE = .012


def materials(m):
    glass = m.add('e_cab_glass', '#183640', roughness=.102)
    glass.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .49
    glass.surface_render_method = 'BLENDED'
    glass.use_backface_culling = True
    m.add('e_console', '#455860', metallic=.12, roughness=.41)
    m.add('e_reflector', '#bbcaca', metallic=.69, roughness=.17)


def notch(y):
    for a, b, xa, xb in zip((1.10, 1.083, 1.058), (1.083, 1.058, .924), CHEEK, CHEEK[1:]):
        if y > b:
            return xa + (xb-xa) * (a-y) / (a-b)
    return CHEEK[-1]


def sheet(part, points, mat, out, smooth=False):
    part.face_uv(points, mat, [(0, 0)]*len(points), out=out, smooth=smooth)


def throat(part, rows, z, centre):
    """Lined opening right through the lower valance. Keep its rim on the shell's own vertices."""
    span = [r for r in rows if r[0][1] <= NOTCH + 1e-6]
    for side in (-1, 1):
        edge = [r[len(r)//2 + 5*side] for r in span]
        back = [(x, y, 9.486) for x, y, _ in edge]
        for i in range(len(edge)-1):
            a, b = edge[i:i+2]
            c, d = back[i:i+2]
            e = (a[0], a[1], a[2]-.021)
            f = (b[0], b[1], b[2]-.021)
            sheet(part, [a, b, f, e], 'e_frame', (-side, -.2, 0))
            sheet(part, [e, f, d, c], 'e_under', (-side, -.2, 0))
        sheet(part, [centre, edge[0], back[0]], 'e_under', (0, -1, 0))
    mid = len(span[-1]) // 2
    for a, b in zip(span[-1][mid-5:mid+5], span[-1][mid-4:mid+6]):
        sheet(part, [a, b, (b[0], b[1], 9.486), (a[0], a[1], 9.486)], 'e_under', (0, -1, 0))
    part.box('e_dark', -.408, .408, .92, 1.104, 9.458, 9.487)
    # recessed handle immediately over the throat
    d = z(0., 1.135)
    part.box('e_dark', -.085, .085, 1.126, 1.145, d-.006, d+.003, .003, 1)
    part.box('e_frame', -.082, .082, 1.141, 1.146, d, d+.005)


def glazing(part, z):
    """The ledge at the foot and the divider above the windscreen are both part of the moulding.
    Continuous ribs with tangential variation in depth. Thin edges are tucked under the inner seal.
    """
    # width, bottom, top, height above the face. Follow the slightly bowed panel, including on the reveal.
    ribs = [
        (1.387, 2.106, 3.228, -.010),
        (1.383, 2.114, 3.222, .010),
        (1.376, 2.120, 3.215, .018),
        (1.360, 2.131, 3.204, .019),
        (1.330, 2.168, 3.157, .010),
        (1.320, 2.173, 3.149, .004),
        (1.319, 2.185, 3.146, -.008),
        (*PANE, -.017),
        (*PANE, -.039),
    ]

    def interp(spec, u, v, delta=0.):
        x, low, high, depth = spec
        x *= u
        y = low + (high-low) * v
        return (x, y, z(x, y) + depth + delta)

    def strip(a, b, mat):
        for axis, n in ((0, 22), (1, 8)):
            for edge in (0, 1):
                for i in range(n):
                    def p(spec, k):
                        uv = (k*2/n-1, edge) if not axis else (2*edge-1, k/n)
                        return interp(spec, *uv)
                    out = ((0, 1-2*edge, .35) if not axis else (1-2*edge, 0, .35))
                    if b[3] > a[3]:
                        out = (-out[0], -out[1], out[2])
                    sheet(part, [p(a, i), p(a, i+1), p(b, i+1), p(b, i)], mat, out, not axis)
    for i, (a, b) in enumerate(zip(ribs, ribs[1:])):
        strip(a, b, ('e_dark', 'e_frame', 'e_dark', 'e_bellows', 'e_frame', 'e_dark', 'e_bellows', 'e_dark')[i])

    pane = (*PANE, -.018)
    for i in range(22):
        for j in range(8):
            for face in (-1, 1):
                points = [interp(pane, (i+di)*2/22-1, (j+dj)/8, -GAUGE if face < 0 else 0.)
                          for di, dj in ((0,0), (1,0), (1,1), (0,1))]
                sheet(part, points, 'e_cab_glass', (0, 0, face), True)
    # Drain rail with an end return at the base of the wiper recess
    for i in range(12):
        a, b = -.98 + i*.162, -.98 + (i+1)*.162
        part.beam('e_dark', (a, 2.014, z(a, 2.014)+.012), (b, 2.014, z(b, 2.014)+.012), .025, .026)
    part.box('e_dark', .958, .985, 2.003, 2.144, 9.789, 9.824)


def cab_interior(part):
    # Lined tunnel, door to saloon, protective partition glazing and bottom rail.
    box = part.box
    box('e_frame', -1.423, 1.423, 1.984, 3.246, 7.42, 7.50)
    box('e_dark', -1.411, 1.411, 3.174, 3.239, 7.496, 9.70)
    box('e_bellows', -1.331, 1.331, 2.081, 2.178, 7.498, 9.764)
    for side in (-1, 1):
        x = side*1.352
        box('e_frame', x-.028, x+.028, 2.075, 3.211, 7.496, 9.740)
        box('e_dark', x-.035, x+.035, 2.384, 2.948, 8.562, 9.377, .025, 2)
        box('e_sill', x-.043, x+.043, 2.382, 2.953, 9.011, 9.033)
    box('e_console', -1.096, -.544, 2.04, 3.065, 7.496, 7.528)
    box('e_sill', -1.073, -.57, 2.123, 3.04, 7.523, 7.541)
    box('e_bellows', -1.046, -.595, 2.151, 3.003, 7.537, 7.554)
    box('e_dark', -1.018, -.623, 2.18, 2.974, 7.552, 7.572)
    box('e_console', -.508, .424, 2.14, 2.99, 7.498, 7.53, .018, 1)
    box('e_sill', -.48, .398, 2.199, 2.967, 7.526, 7.559, .016, 2)
    box('e_dark', -.464, .382, 2.222, 2.944, 7.555, 7.576, .01, 1)
    box('e_console', .715, 1.215, 2.654, 2.961, 7.495, 7.553)
    box('e_dark', .762, 1.176, 2.682, 2.93, 7.543, 7.574)
    # Driver's seat, shaded instrument binnacle, desk with inspection panel and camera.
    box('e_bellows', .341, .864, 2.091, 2.851, 8.072, 8.261, .068, 2)
    box('e_dark', .358, .851, 2.401, 2.776, 8.24, 8.289, .021, 2)
    box('e_console', -.742, 1.287, 2.137, 2.458, 9.012, 9.59, .047, 2)
    box('e_dark', -.662, 1.277, 2.428, 2.509, 8.878, 9.38, .026, 2)
    box('e_frame', -.600, 1.216, 2.20, 2.41, 9.548, 9.617, .018, 1)
    box('e_console', -.579, 1.196, 2.222, 2.395, 9.609, 9.623, .006, 1)
    box('e_dark', .931, 1.138, 2.299, 2.379, 9.622, 9.631)
    box('e_dark', -.039, .034, 2.365, 2.456, 9.60, 9.634)
    part.cylinder('e_frame', (-.003, 2.405, 9.642), .024, .021, axis='z', segments=10)
    part.cylinder('e_dark', (-.003, 2.405, 9.655), .015, .012, axis='z', segments=10)
    box('e_under', -1.309, -.613, 2.968, 3.179, 9.336, 9.674, .019, 1)
    box('e_bellows', -1.278, -1.053, 2.192, 2.343, 9.542, 9.666, .018, 1)
    box('e_dark', -.46, .16, 3.105, 3.149, 9.253, 9.611)
    part.cylinder('e_sill', (-.304, 2.955, 9.452), .008, .303, axis='y', segments=6)


def lights(part, z, head, tail):
    """The transparent shield is also the surface hit by TrainModel.measureLenses."""
    for side in (-1, 1):
        for pair, is_head in ((head, True), (tail, False)):
            cx, cy, w, h = pair
            cx *= side
            x0, x1, y0, y1 = cx-w/2, cx+w/2, cy-h/2, cy+h/2
            depth = z(cx, cy)
            part.box('e_dark', x0-.012, x1+.012, y0-.012, y1+.012, depth-.007, depth+.009, .006, 2)
            part.box('e_frame', x0-.004, x1+.004, y0-.004, y1+.004, depth+.006, depth+.012, .002, 1)
            if is_head:
                for i in range(4):
                    for j in range(4):
                        # Faceted reflectors, a bright interior, then the glass common to the array.
                        x, y = cx + (i-1.5)*.028, cy + (j-1.5)*.027
                        ring = [(math.cos(k*math.pi/4), math.sin(k*math.pi/4)) for k in range(8)]
                        edge = [(x+u*.013, y+v*.013, depth+.020) for u, v in ring]
                        cells = [(x+u*.008, y+v*.008, depth+.014) for u, v in ring]
                        for t in range(8):
                            sheet(part, [edge[t-1], edge[t], cells[t], cells[t-1]], 'e_reflector', (0,0,1), True)
                        sheet(part, cells, 'e_lamp', (0,0,1))
            else:
                part.box('e_tail', x0+.007, x1-.007, y0+.004, y1-.004, depth+.01, depth+.018, .003, 1)
                for j in range(1, 8):
                    y = y0+j*h/8
                    part.box('e_dark', x0+.007, x1-.007, y-.001, y+.001, depth+.017, depth+.020)
            sheet(part, [(x, y, z(x, y)+.026) for x, y in ((x0,y0),(x1,y0),(x1,y1),(x0,y1))],
                  'e_cab_glass', (0,0,1))


def wipers(part, z):
    """Arms turn out from their spindles. The steel spine of each blade is held in four clips
    and the rubber bears on the pane, including at the raised third blade. No motion in game.
    """
    for x in (.202, .404, .802, .901):
        y = 2.072
        d = z(x, y)
        part.cylinder('e_bellows', (x, y, d+.007), .029, .021, axis='z', segments=14)
        part.cylinder('e_frame', (x, y, d+.021), .022, .018, axis='z', segments=12)
        if x != .404:
            part.cylinder('e_dark', (x, y, d+.037), .018, .017, axis='z', segments=12)
        part.cylinder('e_frame', (x, y, d+(.034 if x == .404 else .049)), .010, .009, axis='z', segments=6)

    for pivot, start, end in ((.202, (-.734,2.314), (-.193,2.291)),
                              (.802, (-.13,2.312), (.407,2.293)),
                              (.901, (.976,2.225), (1.248,2.622))):
        def blade(t, h):
            x, y = [a+(b-a)*t for a, b in zip(start, end)]
            return Vector((x, y, z(x,y)-.018+h))
        for i in range(6):
            a, b = i/6, (i+1)/6
            part.beam('e_dark', blade(a, .004), blade(b, .004), .009, .010)
            part.beam('e_frame', blade(a, .012), blade(b, .012), .012, .008)
        # Two rocking yokes and a central sprung bridge, bearing on the blade at four stations.
        for a, b in ((.08, .40), (.60, .92)):
            mid = (a+b)*.5
            for foot in (a,b):
                part.beam('e_bellows', blade(foot,.012), blade(mid,.024), .008, .009)
            part.beam('e_dark', blade(mid, .024), blade(.5, .034), .011, .009)
            part.cylinder('e_frame', blade(mid,.024), .009, .014, axis='z', segments=8)
        a = Vector((pivot, 2.072, z(pivot,2.072)+.037))
        b = blade(.58 if pivot < .9 else .46, .036)
        c = a.lerp(b, .24)
        c.z += .005
        part.beam('e_bellows', a, c, .024, .022)
        part.beam('e_dark', c, b, .014, .010)
        part.beam('e_frame', c, b, .006, .014)
        part.cylinder('e_frame', c, .014, .018, axis='z', segments=8)
        part.beam('e_dark', b, blade(.50, .033), .016, .015)
        part.cylinder('e_dark', blade(.5,.037), .013, .015, axis='z', segments=10)


def build(part, boxes, z, decal, head, tail, front, run, fleet):
    glazing(part, z)
    cab_interior(part)
    for key, (x, y, w, h), lift in (('led_front', front, .009), ('led_runno', run, -.072), ('led_setno', fleet, -.074)):
        if key in boxes:
            decal(part, 'e_led', x-w/2, x+w/2, y-h/2, y+h/2, boxes[key], lift)
    lights(part, z, head, tail)
    wipers(part, z)

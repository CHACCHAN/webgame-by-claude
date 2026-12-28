"""The 81501 and 91003 pilots. See fitdata/tobu-face/README.md.
Station x values are positive half-breadths. The photographed parts are
the pressed wings, beam, visible supports, cocks and boxes. Underside
structure, plate gauges and pipe routing behind them are estimates.
"""
import math

import coupler_n1000 as CN
import roof_n1000 as RN
import train_kit as K
from tobu89_cab import Cab, DOWN, FWD, UP
from tobu89_side import JOIN, LOW, LOWER


def valance(c, s):
    """Close the foot of the cab, with a real cut-out above the shank."""
    corner = c.cheek(s, c.foot)
    if c.art:
        face = [c.point(s*x, c.foot) for x in c.beam8()[:-1]] + corner
        edge = []
        for i, (x, y, z) in enumerate(face):
            a = abs(x)
            if i < len(face)-4:
                foot = 1.072-.168*min(1., max(0., (a-.496)/.086))
                edge.append((x, foot, z+.022))
            else:
                edge.append((s*min(a, LOWER[0][0]), LOW, z))
        # A fine joint between the fairing and the removable beam.
        seam = [(x, y-.009, z+.001) for x, y, z in face]
        c.strip(face, seam, 'rubber', (s*.37, 0., 1.), False)
        c.strip(seam, edge, 'skirt', (s*.46, 0., 1.))
        # Join the bottom two side extrusions where the last panel turns.
        c.sheet([edge[-1], (s*LOWER[1][0], LOW+.025, JOIN),
                 (s*LOWER[2][0], LOW+.074, JOIN), face[-1], seam[-1]], 'skirt', (s, 0., 0.), False)
        x = s*1.002
        c.sheet([(x+u, y, c.src.front(x, 1.12)+d) for y, d, u in
                 ((.904, .026, -.003), (.904, .026, .003), (1.11, .005, .003), (1.11, .005, -.003))],
                'rubber', smooth=False)
    else:
        edge = [q for q in c.under_row(LOW) if q[0]*s >= 0.]
        if s < 0:
            edge.reverse()
        edge.extend(corner[1:])

    # Retreat back to the straight extruded floor. Keep the short
    # raised channel above the drawbar open through to the draft gear.
    rear = []
    for x, y, z in edge:
        h = LOW+max(0., min(1., (.315-abs(x))/.075))*.083
        rear.append((x, h, JOIN))
    c.strip(edge, rear, 'under', DOWN, False)
    c.strip(rear, [(x, LOW, JOIN) for x, y, z in rear], 'under', FWD, False)


def plate(c, s, ribs, colour, *, thick=.022, cap=True):
    """Rib = x bottom, x top, low y, high y, bottom z, top z.
    Six bends around each cut edge give the return and its rolled lip.
    A second contour follows the varying normal round the sides.
    """
    last = None
    for i, (xa, xb, lo, hi, za, zb) in enumerate(ribs):
        start = ribs[max(0, i-1)]
        end = ribs[min(i+1, len(ribs)-1)]
        dx = end[0]-start[0]
        dz = end[4]-start[4]
        length = max(.0001, math.hypot(dx, dz))
        nx, nz = -dz/length, dx/length
        r = min(.004, .2*(hi-lo))

        def p(t, d):
            return (s*(xa+(xb-xa)*t-d*nx), lo+(hi-lo)*t, za+(zb-za)*t-d*nz)
        e = r/(hi-lo)
        ring = [p(0., thick), p(0., r), p(e, 0.), p(1.-e, 0.), p(1., r), p(1., thick)]
        exterior = (s*nx, 0., nz)
        if last is not None:
            for k, out in enumerate(((-s*nx, 0., -nz), DOWN, DOWN, exterior, UP, UP)):
                c.sheet([last[k-1], ring[k-1], ring[k], last[k]], colour, out, k != 0)
        if cap and i in (0, len(ribs)-1):
            direction = 1 if i else -1
            c.sheet(ring, colour, (s*nz*direction, 0., -nx*direction), False)
        last = ring


def urban(c, s):
    # The two splits are skewed. Under each seam is a dark backing
    # strip rather than a painted line. The opening has a sloping jamb.
    plate(c, s, [(0., 0., .195, .607, 10.16, 10.18),
                 (.32, .35, .195, .607, 10.16, 10.18),
                 (.646, .691, .195, .607, 10.158, 10.17)], 'skirt', cap=False)
    plate(c, s, [(.646, .691, .195, .607, 10.158, 10.17),
                 (.652, .697, .195, .607, 10.158, 10.17)], 'rubber', cap=False)
    plate(c, s, [(.652, .697, .195, .607, 10.158, 10.17),
                 (.848, .85, .195, .607, 10.107, 10.113),
                 (.917, .915, .195, .607, 10.071, 10.081),
                 (.94, .946, .202, .607, 10.049, 10.065),
                 (1.113, 1.123, .301, .607, 9.857, 9.904),
                 (1.172, 1.146, .338, .607, 9.777, 9.884),
                 (1.198, 1.168, .35, .623, 9.737, 9.861),
                 (1.218, 1.232, .36, .852, 9.684, 9.779),
                 (1.227, 1.25, .367, .905, 9.604, 9.744),
                 (1.23, 1.312, .39, .917, 9.19, 9.289)], 'skirt', thick=.033)


def prow(c, s):
    # r005, r002: a pair of white vanes, separated down to the grey
    # tie underneath. Neither the upper arch nor the rounded toe is a
    # reflection. The split lines fall in the side bends.
    bends = [(.446, .246, .266, 10.15), (.45, .239, .276, 10.15),
             (.462, .232, .299, 10.147), (.475, .229, .325, 10.142),
             (.588, .229, .535, 10.108), (.628, .229, .591, 10.093),
             (.686, .229, .644, 10.075), (.749, .229, .686, 10.055),
             (.819, .229, .717, 10.031), (.894, .229, .734, 10.011),
             (.97, .23, .741, 9.985), (1.064, .231, .741, 9.955),
             (1.121, .232, .741, 9.94)]
    plate(c, s, [(x, x, a, b, z, z-.012) for x, a, b, z in bends], 'white')
    plate(c, s, [(1.117, 1.117, .236, .737, 9.928, 9.916),
                 (1.14, 1.14, .239, .737, 9.913, 9.901)], 'rubber')
    plate(c, s, [(1.13, 1.13, .233, .741, 9.936, 9.924),
                 (1.17, 1.18, .241, .741, 9.906, 9.888),
                 (1.204, 1.222, .26, .741, 9.859, 9.84),
                 (1.24, 1.267, .295, .741, 9.756, 9.734),
                 (1.265, 1.301, .352, .741, 9.602, 9.566),
                 (1.283, 1.326, .454, .741, 9.404, 9.339),
                 (1.288, 1.334, .569, .741, 9.263, 9.177),
                 (1.289, 1.335, .686, .741, 9.183, 9.108),
                 (1.289, 1.334, .727, .741, 9.165, 9.1)], 'white', thick=.017)


def equipment(part, art, s, red):
    mm = RN._Mesh(part)
    st, bright = ('cp_steel', 'tu_light') if art else ('tu_light', 'cp_worn')
    iron = 'cp_grime'

    def box(mat, a, b, y0, y1, z0, z1):
        RN.box(mm, mat, *sorted((a*s, b*s)), y0, y1, z0, z1)

    # The sill carrier, two inclined web brackets and support for
    # each side wing, behind the cut-out (especially visible on r002).
    box(iron, .404, .517, .665, .956, 9.411, 9.605)
    box(iron, .476, .536, .274, .662, 9.423, 9.571)
    box(iron, .987, 1.105, .438, .966, 9.276, 9.454)
    box(iron, 1.036, 1.182, .415, .572, 9.381, 9.601)
    box(iron, .51, 1.052, .363, .477, 9.374, 9.49)
    if not art:
        if s == 1:
            box('cp_steel', -1.19, 1.19, .252, .5, 9.43, 9.655)
        box(iron, .915, 1.199, .294, .598, 9.186, 9.525)
        RN.beam(mm, st, (s*.551, .387, 9.59), (s*.699, .354, 10.056), .056, .082)
    else:
        RN.beam(mm, iron, (s*.48, .419, 9.439), (s*.512, .44, 10.147), .071, .081)
    box(st, .24, .57, .662, .735, 9.754, 9.927)
    box(st, .232, .301, .715, .761, 9.746, 9.871)
    box(st, .461, .589, .693, .862, 9.554, 9.761)
    for x in (.436, .565):
        RN.beam(mm, st, (s*x, .929, 9.584), (s*x, .719, 9.833), .022, .079)
    # Front of the bracket on the blue car: two channels with tapered
    # returns and little bolted end plates. b01 has a broad solid fascia.
    if not art:
        box(st, .358, .651, .915, .933, 9.668, 10.064)
        box(iron, .366, .644, .933, .937, 9.681, 10.052)
        for x in (.363, .646):
            pc = CN._Piece()
            pc.prism(st, 'x', [(.916, 9.684), (.916, 10.04), (.929, 10.065),
                               (.953, 10.069), (1.052, 9.822), (1.052, 9.69)],
                     x*s-.008, x*s+.008)
            CN._emit(part, pc)
        for u in (.398, .605):
            RN.cyl(mm, bright, (s*u, .911, 10.), (s*u, .891, 10.), .014, seg=6)
        box(st, .739, .862, .929, 1.037, 9.602, 9.827)
        for x in (.77, .83):
            for h in (.947, 1.015):
                RN.cyl(mm, bright, (s*x, h, 9.822), (s*x, h, 9.849), .013, seg=6)
    # Horizontal step below the beam. One end of the set has its
    # red terminal box on the opposite side. The paired hoses sag
    # between the fittings and turn inboard behind the pilot.
    x = .938 if art else .984
    z = 9.903 if art else 9.902
    box(st, x-.231, x+.221, .823, .856, z-.367, z)
    box(iron, x+.078, x+.131, .843, .961, z-.339, z-.231)
    box(iron, .676, .81, .798, .972, 9.409, 9.649)
    if s == red:
        x0 = .907 if art else .754
        box(iron, x0-.062, x0+.062, .783, .932, 9.579, 9.732)
        box('tc_red', x0-.076, x0+.076, .733 if art else .782, .896, 9.666, 9.822)
        box('tc_red', x0-.08, x0+.08, .828, .876, 9.807, 9.838)
        RN.cyl(mm, iron, (s*x0, .823, 9.819), (s*x0, .823, 9.856), .016, seg=6)
    for i in range(1 if s == red else 2):
        a = .605 + i*.108
        b = .736 if art else .766
        RN.tube(mm, 'cp_rubber', [(s*x, y, z) for x, y, z in (
            (a, .861, 9.644), (a, b, 9.66), (a, .588, 9.627), (a-.042, .519, 9.55),
            (a-.106, .512, 9.39), (a-.18, .573, 9.241), (a-.187, .806, 9.172),
            (a-.187, .928, 9.175))], .018, seg=7, caps=(False, False))
        RN.cyl(mm, st, (s*a, b-.04, 9.659), (s*a, b+.028, 9.659), .03, seg=8)
        RN.cyl(mm, bright, (s*a, b, 9.665), (s*a, b-.012, 9.76), .022, seg=6)
        RN.cyl(mm, iron, (s*a, b-.013, 9.759), (s*a, b-.017, 9.766), .016, seg=7)


def add_materials(m):
    m.add('tc_oxide', '#834626', metallic=.42, roughness=.56)


def build(body, gear, src, face, rear):
    c = Cab(body, src)
    for s in (-1, 1):
        valance(c, s)
        (urban if c.art else prow)(c, s)
        equipment(gear, c.art, s, 1 if rear else -1)
    mm = RN._Mesh(gear)
    RN.box(mm, 'cp_steel' if c.art else 'tu_light', -.24, .24, .662, .735, 9.754, 9.927)
    RN.box(mm, 'cp_grime', -.107, .107, .733, .82, 9.713, 9.859)
    # The steel at the contact face darkens away from the machined
    # tracks. Both ends have two gold-coloured air ports (b01, r005).
    first = len(gear.bm.faces)
    CN._head(gear, face, .88, .105)
    gear.bm.faces.ensure_lookup_table()
    for i in range(first, len(gear.bm.faces)):
        f = gear.bm.faces[i]
        x, y, z = K.G(f.calc_center_median())
        name = gear.slots[f.material_index]
        if abs(y-.88) < .089 or z < face-.035:
            continue
        if name == 'cp_grime':
            f.material_index = gear.slot('tc_oxide')
    for h in (.75, 1.01):
        def ring(r, depth):
            return [(r*math.cos(i*math.pi/10), h+r*math.sin(i*math.pi/10), face-depth)
                    for i in range(21)]
        c.strip(ring(.035, .012), ring(.03, .008), 'brass')
        c.strip(ring(.03, .008), ring(.023, .008), 'brass', smooth=False)
        c.strip(ring(.023, .008), ring(.021, .011), 'brass')
    CN._draft_gear(gear, face, .88)

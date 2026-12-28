"""Tobu pilots and fittings. The 30000 frame is open in three places.
Left and right equipment swap ends. The long bellows and double deck
coupling cover are specific to the older Isesaki operation.
"""
import math

import coupler_n1000 as CN
from tobu35_form import Skin, tube
from tobu35_paint import label


def old_frame(body, s, rear):
    """Wrap the shoe under each side, with radiused returns around the
    bottom of each slot, exposed edges and an inset stiffening plate."""
    for hand in (-1, 1):
        def point(x, y, d):
            bend = max(0., (x-1.005)/.29)
            fold = max(0., (x-1.018)/.213)
            return (hand*(x+.096*fold*(y-.21)), y+.036*(x/1.23)**3,
                    9.799-.018*x*x-.169*bend**1.34-.091*(y-.219)+d)
        c = Skin(body, s, point, hand > 0)

        def rib(a, b, mat='pilot'):
            # pairs x, bottom, top, depth, along the continuous bent shell
            def p(v, i, off):
                return (v[0], v[i], v[3]+off)
            for inds, colour, reverse in (
                (((1, 0.), (2, 0.)), mat, False),
                (((1, -.026), (2, -.026)), 'inner', True),
                (((2, 0.), (2, -.026)), 'pilot', False),
                (((1, 0.), (1, -.026)), 'inner', True)):
                p0, p1 = inds
                c.face(colour, [p(a, *p0), p(b, *p0), p(b, *p1), p(a, *p1)], flip=reverse)

        stations = [(0., .142, .22, 0.), (.403, .142, .22, 0.), (.511, .142, .22, 0.),
                    (.532, .142, .226, 0.), (.544, .142, .237, 0.), (.55, .142, .259, 0.),
                    (.626, .142, .259, 0.), (.632, .142, .236, 0.), (.644, .142, .226, 0.),
                    (.665, .142, .22, 0.), (.966, .142, .22, 0.), (.99, .142, .226, 0.),
                    (1.004, .142, .24, 0.), (1.013, .142, .265, 0.)]
        for a, b in zip(stations, stations[1:]):
            rib(a, b)
        c.slab('pilot', (.55, .626, .258, .948), -.026, 0., True)
        # Outer cheek is swept back, then follows the side of the cab.
        bands = [(1.013, .142, .925, 0.), (1.076, .142, .923, 0.),
                 (1.184, .142, .922, 0.), (1.238, .142, .921, 0.),
                 (1.253, .146, .92, -.031), (1.26, .157, .919, -.083),
                 (1.262, .209, .918, -.248), (1.255, .354, .916, -.414)]
        for a, b in zip(bands, bands[1:]):
            rib(a, b)
        c.face('pilot', [(1.013, .263, 0.), (1.013, .263, -.026),
                         (1.013, .925, -.026), (1.013, .925, 0.)])
        c.face('inner', [(1.255, .354, -.414), (1.255, .916, -.414),
                         (1.255, .916, -.440), (1.255, .354, -.440)])
        c.tile('pilot', (.008, .393, .143, .219), .003)
        for y in (.163, .197):
            c.boss('lock', .375, y, .011, .002, .008, 7, .009)
        if (hand < 0) != rear:
            c.moulding((1.016, 1.198, .228, .808), .006, (
                ('seal', 0., .021), ('primer', .004, .023)), n=2, spans=(3, 1), fill='pilot')
        c.rail('jamb', [(1.037, .542, 0.), (1.037, .542, .048), (1.045, .542, .058),
                        (1.145, .542, .058), (1.153, .542, .048), (1.153, .542, 0.)], .008, 7)


def skirt_gear(part, s, rear):
    z = s.end
    part.box('cp_grime', -.526, .526, .616, .678, z-.59, z-.254)
    part.box('cp_dark', -1.227, 1.227, .534, .976, z-1.18, z-.98)
    part.box('cp_steel', -.259, .259, .688, .713, z-.371, z-.089)
    part.box('cp_grime', -.35, .35, .675, .698, z-.444, z-.352)
    for hand in (-1, 1):
        equipment = (hand < 0) != rear

        def box(mat, a, b, y0, y1, d0, d1):
            part.box(mat, *sorted((hand*a, hand*b)), y0, y1, z+d0, z+d1)

        if equipment:
            box('tu_light', .651, 1.006, .372, .746, -.919, -.445)
            box('cp_steel', .654, 1.011, .352, .376, -.918, -.419)
            box('cp_dark', .744, .963, .795, .937, -.664, -.418)
            box('tc_red', .762, .944, .754, .895, -.553, -.4)
            for x in (.681, .966):
                box('cp_grime', x-.018, x+.018, .703, .787, -.464, -.417)
                box('cp_steel', x-.011, x+.011, .71, .781, -.418, -.408)
            if not s.old:
                box('cp_grime', .782, .944, .526, .563, -.447, -.442)
        else:
            box('cp_dark', .68, 1.053, .491, .844, -.97, -.733)
            box('tc_red', .833, .978, .773, .885, -.612, -.493)
            for x in (.71, .795):
                tube(part, 'cp_rubber', [(hand*x, y, z+d) for y, d in
                     ((.571, -.836), (.587, -.66), (.635, -.529), (.69, -.493), (.912, -.484))], .022)
                part.cylinder('cp_steel', (hand*x, .772, z-.481), .031, .104, axis='y', segments=8)
        box('cp_steel', .269, .406, .735, .934, -.887, -.68)
        part.cylinder('cp_rubber', (hand*.339, .827, z-.68), .052, .009, axis='z', segments=10)
        for y in (.811, .826, .841):
            box('cp_grime', .302, .375, y, y+.006, -.678, -.67)
        box('cp_grime', .523, .607, .512, .948, -.772, -.405)
        box('cp_steel', .41, .56, .433, .479, -.59, -.473)
        box('cp_steel', .411, .439, .477, .644, -.548, -.474)
        box('cp_dark', .251, .287, .701, .919, -.512, -.423)


def steel_work(body, gear, s, rear):
    """Carrier, folded return lips, hoses and pivots visible in a21."""
    z = s.end
    c = Skin(body, s, lambda x, y, d: (x, y, z+d))
    hand = 1 if rear else -1
    x = hand*.853
    c.label('face', label(4, 4, 393, 84), (x-.12, x+.12, .521, .57), -.438)
    # The box at the opposite side carries the brake pipe cock. Its
    # lower shelf runs inward behind the opening, below the coupler.
    for a, b, y0, y1, lo, hi, mat in (
            (.044, .625, .368, .412, -.727, -.56, 'pilot'),
            (.361, .69, .515, .551, -.762, -.592, 'case'),
            (.331, .368, .477, .61, -.781, -.563, 'metal'),
            (.668, .857, .363, .782, -.845, -.593, 'inner')):
        c.slab(mat, (*sorted((-a*hand, -b*hand)), y0, y1), lo, hi, True)
    for dx in (.016, .157):
        xx = x+hand*dx
        c.slab('lock', (xx-.033, xx+.033, .361, .393), -.445, -.428, True)
    for h in (-1, 1):
        for y in (.383, .738):
            c.boss('metal', x+h*.134, y, .009, -.446, -.439, 6)
        for y in (.626, .666):
            c.slab('lock', (*sorted((.177*h, .531*h)), y, y+.007), -.254, -.238, True)
        c.slab('primer', (*sorted((.403*h, .516*h)), .426, .467), -.489, -.443, True)
        for xx, yy in ((h*.45, .447), (h*.426, .649), (h*.304, .649), (h*.214, .699)):
            c.boss('bowl', xx, yy, .012, -.476 if yy < .5 else -.254,
                   -.432 if yy < .5 else -.228, 6)
        tube(gear, 'cp_rubber', [(h*a, y, z+d) for a, y, d in (
            (.141, .786, -.251), (.197, .813, -.353), (.268, .856, -.569),
            (.29, .748, -.712), (.232, .6, -.818), (.224, .563, -.992))], .023)
        # Diagonal braces under the cab floor.
        gear.beam('cp_grime', (h*.174, .68, z-.313), (h*.405, .873, z-.628), .037, .045)
    for y in (.468, .688):
        tube(gear, 'cp_steel', [(-hand*a, y, z+d) for a, d in (
            (.702, -.651), (.714, -.534), (.745, -.496), (1.105, -.496))], .014)
        cc = -hand*.935
        c.boss('metal', cc, y, .029, -.516, -.47, 8)
        c.slab('lock', (cc-.052, cc+.052, y-.007, y+.007), -.476, -.458)
    c.boss('sill', -hand*.766, .812, .027, -.516, -.409, 9, r1=.017)
    c.boss('grille', -hand*.766, .812, .009, -.41, -.406, 8)


def double_deck(body, s):
    # a18 and a08. Two separate hinged shutters with convex centres,
    # an off-centre row of catches and a shallow common casting.
    c = Skin(body, s, lambda x, y, d: (x, y, s.end+d))
    c.moulding((-.271, .271, .29, .71), .063, (
        ('case', 0., -.37), ('case', 0., -.082), ('pilot', .013, -.066)), n=4, fill='pilot')
    for i, y in enumerate((.4, .597)):
        w = .247 if i else .218
        c.slab('inner', (-w, w, y-.086, y+.086), -.068, -.046)
        c.slab('primer', (-w+.005, w-.005, y-.081, y+.081), -.047, -.041)
        c.slab('saddle', (-w+.052, w-.02, y-.079, y+.079), -.043, -.039)
        base = None
        for k in range(9):
            a = (k-4)*math.pi/10
            height, depth = y+.076*math.sin(a), -.042+.039*math.cos(a)
            next_line = [(-w+.069, height, depth), (w-.061, height, depth)]
            if base:
                c.link('metal', base, next_line, True, False)
                for hand, j in ((-1, 0), (1, 1)):
                    c.face('case', [base[j], next_line[j], (base[j][0], y, -.039)], flip=hand < 0)
            base = next_line
        for x in (-w+.045, w-.036):
            c.boss('lock', x, y, .019, -.041, -.019, n=8)
            c.boss('chrome', x, y, .012, -.019, -.015, n=6)
        for h in (-1, 1):
            for x in (-w+.019, w-.019):
                c.boss('case', x, y+h*.068, .008, -.043, -.037, n=6)


def modern_frame(body, gear, s, rear):
    # e51 and t35 show the diagonal step at each side of the centre
    # panel. The outer panels return behind the front of the coupler.
    z = s.end
    c = Skin(body, s, lambda a, b, d: (a, b, z+d))
    c.slab('inner', (-.554, .554, .646, .721), -.542, -.258, True)
    c.slab('primer', (-.559, .559, .647, .712), -.26, -.242, True)
    equipment = -1 if rear else 1
    for h in (-1, 1):
        def anchor(x, y, d):
            bend = max(0., x-.47)/.726
            return (h*x, y, z-.113-.034*x*x-.298*bend**2+d)
        p = Skin(body, s, anchor, h > 0)
        stations = [(0., .15, .45), (.434, .15, .45), (.44, .15, .45),
                    (.491, .15, .45), (.505, .15, .447), (.517, .15, .439),
                    (.59, .15, .364), (.603, .15, .358), (.619, .15, .355),
                    (.858, .15, .355), (1.011, .149, .354),
                    (1.127, .149, .353), (1.161, .149, .356), (1.175, .153, .374)]
        for (x, l, a), (u, m, b) in zip(stations, stations[1:]):
            edge = [(x, l, 0.), (u, m, 0.), (u, b, 0.), (x, a, 0.)]
            inner = [(t, y, -.022) for t, y, _ in edge]
            p.face('rub' if x == .434 else 'pilot', edge, smooth=True)
            p.face('inner', inner, True, True)
            p.face('pilot', [edge[3], edge[2], inner[2], inner[3]])
            p.face('inner', [inner[0], inner[1], edge[1], edge[0]])
        # Swept corner turned up into the sloping thin stanchion.
        strips = [
            [(1.175, .153, .0), (1.19, .204, .003), (1.2, .342, .017),
             (1.234, .606, .014), (1.284, .92, .014)],
            [(1.175, .374, .0), (1.171, .386, .0), (1.172, .416, .0),
             (1.203, .606, .0), (1.248, .92, .0)]]
        for a, b in zip(tuple(zip(*strips)), tuple(zip(*strips))[1:]):
            rim = [a[1], a[0], b[0], b[1]]
            cut = [(x, y, d-.035) for x, y, d in rim]
            p.face('pilot', rim, True)
            p.face('inner', cut, True, True)
            p.face('pilot', [cut[0], rim[0], rim[3], cut[3]])
            p.face('inner', [rim[1], cut[1], cut[2], rim[2]])
        p.slab('grille', (.411, .437, .447, .937), -.209, -.177)
        # Silver footsteps and a bent wire grab under each cheek.
        side = Skin(body, s, lambda a, b, d: (a*h, b, z+d), h > 0)
        side.slab('case', (.695, 1.204, .84, .864), -.381, -.154, True)
        side.slab('silver', (.695, 1.204, .859, .869), -.369, -.152, True)
        for x in (.743, 1.149):
            side.slab('inner', (x, x+.018, .84, .934), -.437, -.337)
        side.rail('jamb', [(.621, .935, -.238), (.621, .883, -.211),
                           (.633, .876, -.201), (.691, .876, -.201),
                           (.702, .883, -.211), (.702, .935, -.238)], .006)
        if h != equipment:
            # Box door, hinges, rain lip and the marking on the lid.
            side.slab('case', (.621, 1.082, .36, .743), -.624, -.427, True)
            side.slab('primer', (.629, 1.073, .373, .735), -.429, -.418)
            for x in (.72, .976):
                side.slab('lock', (x-.029, x+.029, .363, .383), -.423, -.406)
                side.slab('metal', (x-.018, x+.018, .705, .763), -.424, -.402)
            x = h*.85
            c.label('face', label(4, 4, 393, 84), (x-.12, x+.12, .525, .574), -.416)
        else:
            # Pipes turn across the opening and up behind the step.
            side.slab('saddle', (.635, .888, .336, .674), -.819, -.614)
            for y in (.604, .715):
                side.rail('sill', [(.705, y+.125, -.468), (.705, y+.032, -.471),
                                  (.725, y, -.469), (1.074, y, -.468),
                                  (1.1, y+.021, -.468), (1.1, y+.093, -.468)], .014)
                for a in (.748, 1.02):
                    side.slab('case', (a, a+.031, y-.021, y+.022), -.492, -.445, True)
            side.slab('lock', (.829, .886, .548, .659), -.487, -.441)
            side.boss('sill', .858, .615, .032, -.443, -.398)
        gear.beam('cp_grime', (h*.172, .668, z-.303), (h*.387, .886, z-.611), .038, .042)


def build(body, gear, shape, rear):
    CN._head(gear, shape.end, .88, .10)
    CN._draft_gear(gear, shape.end, .88)
    skirt_gear(gear, shape, rear)
    if shape.old:
        old_frame(body, shape, rear)
        steel_work(body, gear, shape, rear)
        if shape.connect:
            double_deck(body, shape)
    else:
        modern_frame(body, gear, shape, rear)

"""Flight-line tow tractor and mobile power unit. Local -X faces forward.
Static, unlit fittings. The common vehicle builder supplies the wheels.
"""
import math

import prop_kit as K


def _flank(side):
    return K.Matrix.Diagonal((1, 1, side, 1))


def _corners(x0, x1, y0, y1, cut):
    """A plate cut across all four corners, in its own plane."""
    return [(x0 + cut, y0), (x1 - cut, y0), (x1, y0 + cut), (x1, y1 - cut),
            (x1 - cut, y1), (x0 + cut, y1), (x0, y1 - cut), (x0, y0 + cut)]


def _profile(m, mat, points, z0, z1):
    m.loft(mat, [[(x, y, z) for x, y in points] for z in (z0, z1)])


def _panel(m, mat, x0, x1, y0, y1, z0, z1, cut, lip=0):
    """Fold the outside edge of a pressing back towards the cabinet."""
    shape = _corners(x0, x1, y0, y1, cut)
    rings = [[(x, y, z) for x, y in shape] for z in (z0, z1 - lip)]
    if lip:
        face = _corners(x0 + lip, x1 - lip, y0 + lip, y1 - lip, cut - .58 * lip)
        rings.append([(x, y, z1) for x, y in face])
    m.loft(mat, rings)


def _cap(m, mat, x0, x1, y0, y1, half, cut, lip):
    """Plan with clipped ends and a narrow rolled shoulder at the top."""
    with m.at(K.rot_x(-math.pi / 2)):
        _panel(m, mat, x0, x1, -half, half, y0, y1, cut, lip)


def _louvres(m, s, mat, x0, x1, y0, y1, z, n, depth, edge=.26):
    m.box(s['black'], x0, x1, y0, y1, z - .013, z)
    pitch = (y1 - y0) / n
    for i in range(n):
        y = y0 + i * pitch
        # Each blade leans out over the dark opening below it.
        section = [(y + edge * pitch, z - .004), (y + edge * pitch, z + depth),
                   (y + .96 * pitch, z - .004)]
        m.loft(mat, [[(x, h, d) for h, d in section] for x in (x0 + .008, x1 - .008)])


def _axles(m, s, axle, centre, inner):
    for x in (-axle, axle):
        m.cyl(s['iron'], (x, centre, -inner), (x, centre, inner), centre * .24, seg=8)


def _tug_chassis(m, s):
    yellow = s['yellow']
    _axles(m, s, 1.22, .37, .90 - .11)
    m.box(s['black'], -1.735, 1.735, .24, .87, -.736, .736, .051, 1)
    m.box(s['iron'], -1.53, 1.54, .166, .29, -.405, .405, .04, 1)
    for side in (-1, 1):
        with m.at(_flank(side)):
            m.box(s['iron'], -1.79, 1.79, .192, .36, .47, .704)
            # Each mudguard is a thick side casting, with the wheel opening
            # carried all the way back to the dark inner wall.
            for x in (-1.22, 1.22):
                with m.at(K.move(x, 0, 0)):
                    opening = [(-.44, .28), (-.44, .525), (-.39, .626), (-.24, .792),
                               (-.19, .811), (.19, .811), (.24, .792), (.39, .626),
                               (.44, .525), (.44, .28)]
                    casting = []
                    for z, d in ((.703, 0), (.933, 0), (.95, .017)):
                        corners = [(.555 - d, .28), (.555 - d, .88 - d / 3), (.514 - d / 2, .933 - d),
                                   (-.514 + d / 2, .933 - d), (-.555 + d, .88 - d / 3), (-.555 + d, .28)]
                        casting.append([(u, v, z) for u, v in opening + corners])
                    m.loft(yellow, casting)
                    # Flanged extension over the outside shoulder of the tyre.
                    rim = [(-.472, .379), (-.472, .542), (-.421, .644), (-.256, .826),
                           (-.201, .849), (.201, .849), (.256, .826), (.421, .644),
                           (.472, .542), (.472, .379)]
                    _profile(m, s['trim'], [(u * .99, max(v - .005, .38)) for u, v in opening] + rim[::-1], .931, 1.016)
                    m.box(s['trim'], .445, .478, .126, .404, .731, .996)
                lens = s['amber'] if x < 0 else s['stop']
                centre = 1.612 if x > 0 else -1.612
                m.box(s['trim'], centre - .079, centre + .079, .772, .853, .942, .963)
                m.box(lens, centre - .064, centre + .064, .785, .84, .956, .975)
            # Recessed footwell with a lower steel step between the axles.
            m.box(s['iron'], -.705, .705, .201, .475, .65, .799)
            m.box(yellow, -.676, .68, .285, .445, .761, .827)
            for x in (-.522, .522):
                m.box(s['trim'], x - .046, x + .046, .158, .264, .635, .959)
            m.box(s['brushed'], -.612, .612, .188, .239, .784, .982, .012, 1)
            m.box(s['trim'], -.644, .644, .451, .482, .77, .967)
            for h, start in ((.239, .836), (.482, .856)):
                for i in range(3):
                    z = start + i * .041
                    m.box(s['steel'], -.57, .57, h - .005, h + .006, z, z + .018)


def _cab(m, s):
    yellow, trim = s['yellow'], s['trim']
    # Both screens slope in towards the roof. The rubber, glass and wipers
    # are all placed in the plane of the respective screen.
    base, top = 1.045, 1.974
    _profile(m, yellow, [(-.684, .488), (.708, .488), (.708, base), (.646, top),
                         (-.518, top), (-.684, base)], -.789, .789)
    for end, x, rake in ((-1, -.684, .166), (1, .708, -.062)):
        lean = K.rot_z(-math.atan2(rake, top - base))
        with m.at(K.move(x, base, 0) @ lean @ K.rot_y(end * math.pi / 2)):
            _panel(m, trim, -.751, .751, .111, .905, -.011, .016, .056)
            _panel(m, s['glass'], -.726, .726, .139, .88, .008, .022, .041)
            for pivot in ((-.54, .188) if end < 0 else (-.22,)):
                arm = [(pivot - .012, .085), (pivot + .011, .079),
                       (pivot + .225, .418), (pivot + .207, .427)]
                _profile(m, trim, arm, .028, .042)
                blade = [(pivot + .006, .217), (pivot + .019, .203),
                         (pivot + .43, .62), (pivot + .417, .634)]
                _profile(m, trim, blade, .021, .036)
                m.cyl(s['iron'], (pivot, .091, -.006), (pivot, .091, .046), .026, seg=6)

    for side in (-1, 1):
        with m.at(_flank(side)):
            # Door hem follows the sloping pillars and clears both wings.
            for mat, d, z in ((trim, 0, .801), (yellow, .014, .816)):
                _profile(m, mat, [(-.595 + d, .533 + d), (.543 - d, .533 + d),
                                  (.58 - d, .571 + d), (.58 - d, 1.866 - d),
                                  (.552 - d, 1.919 - d), (-.389 + d, 1.919 - d),
                                  (-.452 + d, 1.863 - d), (-.595 + d, 1.049)],
                         z - .019, z)
            for mat, d, z in ((trim, 0, .828), (s['glass'], .021, .835)):
                _profile(m, mat, [(-.546 + d, 1.041 + d), (.53 - d, 1.041 + d),
                                  (.53 - d, 1.825 - d), (.493 - d, 1.87 - d),
                                  (-.38 + d, 1.87 - d), (-.416 + d, 1.833 - d)],
                         z - .015, z)
            m.box(trim, -.117, -.078, 1.046, 1.869, .824, .846)
            m.box(s['iron'], -.086, -.076, 1.071, 1.843, .837, .849)
            m.box(trim, .268, .493, .863, .967, .807, .829)
            m.box(s['brushed'], .292, .475, .914, .943, .822, .859)
            # Fold along the lower edge keeps the flat door skin stiff.
            _profile(m, yellow, [(-.486, .604), (.471, .604), (.411, .679), (-.426, .679)], .808, .828)
            for y in (.661, 1.087):
                m.box(s['iron'], -.622, -.554, y, y + .088, .784, .839)
            # Bent entry rail and a mirror on a folded steel arm.
            m.sweep(s['brushed'], [(.63, 1.034, .78), (.63, 1.083, .914),
                                   (.63, 1.523, .914), (.63, 1.562, .778)],
                    K.circle_pts(0, 0, .018, 6), up=(1, 0, 0))
            m.box(trim, -.574, -.507, 1.32, 1.446, .76, .827)
            m.cyl(s['iron'], (-.546, 1.38, .81), (-.647, 1.461, 1.004), .021, seg=6)
            with m.at(K.move(-.643, 1.526, 1.) @ K.rot_y(.23)):
                m.box(trim, -.041, .031, -.128, .128, -.089, .089, .021, 1)
                m.box(s['chrome'], .024, .037, -.109, .109, -.073, .073)

    _cap(m, trim, -.594, .727, 1.941, 1.986, .843, .063, .011)
    _cap(m, yellow, -.606, .744, 1.968, 2.028, .861, .078, .019)
    for z in (-.48, 0, .48):
        m.prism(yellow, _corners(-.447, .575, z - .041, z + .041, .018), 2.024, 2.044, 1, .866)
    # Amber warning beacon, parked and dark.
    m.cyl(trim, (.486, 2.023, -.675), (.486, 2.065, -.675), .096, .084, seg=10)
    m.lathe(s['amber'], [(.076, 2.058), (.068, 2.141), (.055, 2.156)], seg=10, cx=.486, cz=-.675)


_FRONT_PIN = 2.038


def _tug_ends(m, s):
    yellow, trim, iron = s['yellow'], s['trim'], s['iron']
    for end in (-1, 1):
        with m.at(K.rot_y(end * math.pi / 2)):
            # Bumper, contrasting bands and recessed surrounds to the lamps.
            m.box(yellow, -.94, .94, .206, .582, 1.678, 1.9, .044, 1)
            m.box(yellow, -.899, .899, .539, .966, 1.703, 1.841, .04, 1)
            for side in (-1, 1):
                with m.at(K.Matrix.Diagonal((side, 1, 1, 1))):
                    for i in range(3):
                        u = .243 + i * .169
                        _profile(m, trim, [(u, .542), (u + .087, .542),
                                           (u + .192, .249), (u + .105, .249)], 1.887, 1.905)
                    m.box(trim, .815, .902, .245, .538, 1.868, 1.924)
                    _panel(m, trim, .453, .842, .635, .872, 1.824, 1.869, .036, .012)
                    if end < 0:
                        _panel(m, s['brushed'], .478, .73, .661, .845, 1.86, 1.881, .029)
                        _panel(m, s['lamp'], .494, .713, .677, .828, 1.87, 1.892, .02, .009)
                    else:
                        m.box(s['lamp'], .477, .55, .665, .842, 1.86, 1.883)
                        _panel(m, s['stop'], .558, .739, .659, .847, 1.852, 1.889, .021, .011)
                    m.box(s['amber'], .748, .82, .664, .842, 1.851, 1.886)
            if end < 0:
                _louvres(m, s, iron, -.411, .411, .585, .923, 1.85, 7, .024)
                m.box(trim, -.021, .021, .589, .921, 1.838, 1.88)
            else:
                # Rear ballast stack and a central inset for the hitch.
                for height in (.669, .787, .903):
                    m.box(iron, -.394, .394, height, height + .016, 1.834, 1.854)

            pin = _FRONT_PIN if end < 0 else 1.979
            m.box(iron, -.222, .222, .241, .581, 1.886, 1.936, .018, 1)
            jaw = [(-.165, 1.921), (-.104, pin + .087), (.104, pin + .087), (.165, 1.921)]
            for y in (.285, .495):
                m.prism(s['brushed'], jaw, y, y + .052)
            if end < 0:
                m.cyl(iron, (0, .333, pin), (0, .376, pin), .084, seg=10)
            m.cyl(iron, (0, .248, pin), (0, .557, pin), .038, seg=8)
            m.box(s['red'], -.113, .113, .545, .581, pin - .029, pin + .029)

    # Short downward-facing exhaust at the rear, tucked under the bumper.
    m.cyl(iron, (1.597, .245, -.581), (1.887, .166, -.581), .054, seg=10)
    m.cyl(s['black'], (1.874, .17, -.581), (1.893, .164, -.581), .042, seg=10)

    # Sloping engine cover. The cut corners leave a strip of flat wing
    # between the lid and the outside of the wheel opening.
    m.box(trim, -1.776, -.676, .852, .949, -.742, .742)
    rings = []
    for y, fall, inset in ((.94, 0, 0), (1.122, .108, 0), (1.152, .108, .043)):
        plan = _corners(-1.795 + inset, -.711 - inset, -.754 + inset, .754 - inset, .084 - inset)
        rings.append([(x, y + fall * (x + .711), z) for x, z in plan])
    m.loft(yellow, rings)
    with m.at(K.move(-.711, 1.152, 0) @ K.rot_z(math.atan(.108))):
        for i in range(5):
            x = -.41 - i * .075
            m.box(trim, x, x + .034, -.012, .008, -.45, .45)
        for z in (-.59, .59):
            m.box(yellow, -.856, -.148, -.008, .023, z - .033, z + .033, .009, 1)
    for side in (-1, 1):
        with m.at(_flank(side)):
            m.box(trim, -.955, -.887, .917, 1.056, .733, .769)
            m.box(s['brushed'], -.946, -.896, .97, 1.019, .757, .784)
    # Shorter rear deck, hatch cover, hold-downs and off-centre filler.
    _cap(m, yellow, .686, 1.807, .85, 1.105, .816, .087, .041)
    m.box(trim, .836, 1.641, 1.098, 1.124, -.634, .634)
    m.box(yellow, .849, 1.626, 1.119, 1.147, -.619, .619, .009, 1)
    for z in (-.422, .422):
        m.box(iron, .805, .897, 1.1, 1.161, z - .084, z + .084)
        m.box(s['brushed'], 1.569, 1.681, 1.093, 1.153, z - .039, z + .039)
    m.cyl(trim, (1.323, 1.141, -.369), (1.323, 1.192, -.369), .104, .094, seg=10)
    m.box(s['brushed'], 1.308, 1.338, 1.179, 1.21, -.446, -.292)


def _towbar(m, s):
    # Pivot about the front pin. The outside corner of the fork reaches
    # x = -5.20 in the tractor frame.
    pin, angle, half = _FRONT_PIN, .22, .234
    tip = -(5.2 - pin - half * math.sin(angle)) / math.cos(angle)
    yellow, steel, iron = s['yellow'], s['steel'], s['iron']
    with m.at(K.move(-pin, .415, 0) @ K.rot_y(angle)):
        # Lunette, draw tube, shear coupling and safety bands.
        m.loft(steel, [[(x, y, z) for x, z in K.circle_pts(0, 0, radius, 10)]
                       for radius, y in ((.048, -.041), (.09, -.041), (.09, .041), (.048, .041))], loop=True)
        m.box(steel, -.279, -.058, -.044, .044, -.055, .055)
        m.cyl(s['brushed'], (-.371, 0, 0), (-.203, 0, 0), .092, .076, seg=10)
        m.cyl(steel, (tip + .325, 0, 0), (-.291, 0, 0), .068, seg=12)
        for start in (-.388, tip + .769):
            m.cyl(yellow, (start - .29, 0, 0), (start, 0, 0), .073, seg=10)
            m.cyl(s['trim'], (start - .19, 0, 0), (start - .102, 0, 0), .076, seg=10)
        m.cyl(iron, (-.297, -.098, 0), (-.297, .098, 0), .029, seg=6)
        # Lifting grips. Front grip stands above the folding parking leg.
        for x in (-.76, tip + .966):
            m.sweep(iron, [(x, .052, 0), (x - .061, .164, 0),
                           (x - .348, .164, 0), (x - .409, .052, 0)],
                    K.circle_pts(0, 0, .018, 6), up=(0, 0, 1))
        foot = tip + .833
        m.box(iron, foot - .081, foot + .081, -.136, -.046, -.073, .073)
        m.cyl(s['brushed'], (foot, -.093, -.094), (foot, -.093, .094), .029, seg=6)
        m.box(yellow, foot - .044, foot + .044, -.403, -.113, -.043, .043)
        m.box(iron, foot - .092, foot + .092, -.415, -.38, -.168, .168, .01, 1)
        # Fork with opposed pick-up pins, crossbar and locking lever.
        m.cyl(s['brushed'], (tip + .262, 0, 0), (tip + .441, 0, 0), .111, .084, seg=10)
        m.box(yellow, tip + .192, tip + .341, -.092, .092, -.213, .213, .026, 1)
        for side in (-1, 1):
            with m.at(_flank(side)):
                _profile(m, yellow, [(tip, -.045), (tip + .039, -.081),
                                     (tip + .288, -.081), (tip + .288, .081),
                                     (tip + .039, .081), (tip, .045)], .166, half)
                m.cyl(iron, (tip + .084, 0, .103), (tip + .084, 0, .266), .036, .049, seg=8)
                m.box(s['red'], tip + .065, tip + .202, -.019, .019, .25, .285)
        m.cyl(iron, (tip + .263, .077, 0), (tip + .263, .143, 0), .036, seg=6)
        m.box(s['red'], tip + .239, tip + .463, .121, .151, -.022, .022)


def tug(m, s):
    _tug_chassis(m, s)
    _cab(m, s)
    _tug_ends(m, s)
    _towbar(m, s)


def _cart_frame(m, s, paint):
    iron, trim = s['iron'], s['trim']
    _axles(m, s, .88, .24, .69 - .08)
    # Fuel tank between the frame rails and the turntable above the steering axle.
    _profile(m, iron, [(-.513, .239), (-.466, .199), (.545, .199), (.597, .239),
                       (.597, .476), (-.513, .476)], -.532, .532)
    m.cyl(trim, (-.88, .284, 0), (-.88, .455, 0), .253, seg=8)
    m.box(trim, -1.13, 1.205, .441, .588, -.602, .602)
    for side in (-1, 1):
        with m.at(_flank(side)):
            m.box(iron, -1.157, 1.277, .409, .557, .438, .588)
            m.box(paint, -.528, .529, .334, .524, .527, .64)
            for x in (-.306, .306):
                m.box(trim, x - .109, x + .109, .358, .459, .626, .651)
            for x in (-.88, .88):
                m.box(trim, x - .096, x + .096, .184, .41, .35, .495)
                # Folded steel mudguard with a turned-down lip at each end.
                arc = [(-.325, .222), (-.297, .392), (-.187, .542),
                       (.187, .542), (.297, .392), (.325, .222)]
                outer = [(-.36, .222), (-.333, .402), (-.203, .58),
                         (.203, .58), (.333, .402), (.36, .222)]
                _profile(m, s['brushed'], [(x + u, y) for u, y in arc + outer[::-1]], .56, .792)
    _profile(m, iron, [(1.194, .37), (1.278, .37), (1.301, .393), (1.301, .549),
                       (1.278, .572), (1.194, .572)], -.674, .674)


def _drawbar(m, s, paint):
    # The parked A-frame is latched upright, its eye open through the centre.
    iron, steel = s['iron'], s['steel']
    with m.at(K.rot_y(-math.pi / 2)):
        _louvres(m, s, iron, -.547, .547, .693, 1.447, 1.165, 10, .026)
        for side in (-1, 1):
            with m.at(K.Matrix.Diagonal((side, 1, 1, 1))):
                m.box(iron, .253, .322, .258, .334, .824, 1.261)
                m.cyl(steel, (.235, .303, 1.225), (.437, .303, 1.225), .049, seg=8)
                _profile(m, paint, [(.333, .313), (.416, .313), (.069, 1.306), (0, 1.306)],
                         1.206, 1.272)
                m.box(s['trim'], .461, .601, .573, .66, 1.144, 1.168)
                m.box(s['amber'], .474, .59, .584, .649, 1.161, 1.18)
        m.box(s['brushed'], -.276, .276, .641, .709, 1.231, 1.282)
        m.box(iron, -.076, .076, 1.203, 1.352, 1.192, 1.273)
        m.loft(steel, [[(x, y, z) for x, y in K.circle_pts(0, 1.421, radius, 10)]
                       for radius, z in ((.054, 1.207), (.099, 1.207), (.099, 1.268), (.054, 1.268))],
               loop=True)
        m.box(iron, -.174, -.145, 1.147, 1.234, 1.137, 1.303)
        m.box(s['red'], -.166, .144, 1.169, 1.216, 1.275, 1.306)


def _cabinet(m, s, paint):
    trim = s['trim']
    _cap(m, paint, -1.156, 1.207, .541, 1.534, .664, .064, 0)
    _cap(m, trim, -1.169, 1.221, 1.52, 1.563, .686, .072, 0)
    _cap(m, s['white'], -1.186, 1.242, 1.554, 1.73, .725, .084, .034)
    # Rain cap over the recessed hot-air outlet.
    m.box(trim, -.948, -.449, 1.721, 1.767, -.472, .472)
    m.box(s['white'], -.984, -.412, 1.754, 1.792, -.51, .51, .011, 1)
    for z in (-.486, 0, .486):
        m.box(s['white'], -.298, 1.056, 1.711, 1.754, z - .026, z + .026)
    for side in (-1, 1):
        with m.at(_flank(side)):
            # Removable grilles and side service doors. Leave the left-hand
            # door clear for the lead and its two hangers.
            for a, b in ((-1.075, -.407), (-.372, 1.12)):
                m.box(trim, a, b, .613, 1.469, .655, .672)
                _panel(m, paint, a + .011, b - .011, .627, 1.455, .667, .686, .024, .008)
            _louvres(m, s, paint, -1.007, -.483, .709, 1.384, .695, 8, .016, edge=.365)
            for x in (-.287, 1.033):
                m.box(trim, x - .036, x + .036, 1.298, 1.411, .676, .701)
                m.box(s['steel'], x - .02, x + .02, 1.323, 1.382, .694, .709)
                m.box(s['brushed'], x - .057, x + .057, .6, .658, .663, .707)
            if side < 0:
                _louvres(m, s, paint, -.167, .897, .735, 1.143, .695, 6, .016, edge=.365)


def _lead(m, s):
    # One continuous rubber lead. It leaves the gland at the back, makes
    # two turns over the saddles and ends in the plug clipped between them.
    iron, trim = s['iron'], s['trim']
    m.box(iron, .962, 1.081, 1.091, 1.202, .676, .799)
    m.cyl(trim, (1.024, 1.008, .738), (1.024, 1.112, .738), .032, .051, seg=8)
    path = [(1.024, 1.044, .738)]

    def bend(a, b, c, steps):
        path.extend(K.bezier(path[-1], a, b, c, steps)[1:])

    bend((1.024, .71, .728), (.76, .589, .728), (.332, .589, .728), 6)
    bend((-.01, .589, .728), (-.232, .689, .728), (-.232, .946, .728), 6)
    for i, z in enumerate((.728, .787)):
        x = path[-1][0]
        low = 1.17 - .024 * i
        bend((x, 1.122, z), (-.129, 1.222, z), (-.018, 1.222, z), 4)
        bend((.078, 1.222, z), (.21, low, z), (.363, low, z), 3)
        bend((.512, low, z), (.658, 1.222, z), (.749, 1.222, z), 3)
        bend((.858, 1.222, z), (.939, 1.139, z), (.939, 1.025, z), 4)
        if not i:
            bend((.939, .784, .728), (.724, .688, .728), (.34, .688, .758), 6)
            bend((.052, .688, .78), (-.199, .753, .787), (-.199, .992, .787), 6)
    bend((.939, .935, .787), (.853, .858, .782), (.743, .858, .766), 4)
    bend((.638, .858, .753), (.598, .912, .758), (.461, .912, .758), 3)
    m.sweep(trim, path, K.circle_pts(0, 0, .026, 6), up=(0, 0, 1))
    for x in (-.018, .749):
        m.box(s['brushed'], x - .049, x + .049, 1.149, 1.195, .672, .837)
        m.box(iron, x - .053, x + .053, 1.161, 1.265, .815, .843)
    m.cyl(trim, (.394, .912, .758), (.514, .912, .758), .058, .032, seg=8)
    m.box(iron, .15, .405, .85, .975, .695, .822, .024, 1)
    m.box(s['brushed'], .205, .243, .835, .986, .674, .831)
    m.box(s['yellow'], .12, .184, .854, .972, .702, .815)
    m.box(s['black'], .081, .129, .864, .958, .71, .809)


def _controls(m, s, paint):
    iron, trim, steel = s['iron'], s['trim'], s['steel']
    with m.at(K.rot_y(math.pi / 2)):
        _louvres(m, s, iron, -.399, .399, .663, .961, 1.217, 5, .024)
        for side in (-1, 1):
            u = .521 * side
            m.box(trim, u - .078, u + .078, .413, .528, 1.294, 1.309)
            m.box(s['stop'], u - .062, u + .062, .429, .512, 1.302, 1.318)
        # Deep visor with side cheeks over a recessed instrument panel.
        _panel(m, trim, -.539, .539, 1.003, 1.469, 1.196, 1.226, .029)
        m.box(iron, -.503, .503, 1.034, 1.438, 1.221, 1.239)
        m.box(paint, -.56, .56, 1.452, 1.487, 1.199, 1.306)
        for side in (-1, 1):
            u = .543 * side
            m.loft(paint, [[(x, 1.029, 1.201), (x, 1.029, 1.248),
                            (x, 1.463, 1.305), (x, 1.463, 1.201)] for x in (u - .016, u + .016)])
        for x in (-.365, -.161):
            m.cyl(trim, (x, 1.303, 1.233), (x, 1.303, 1.265), .076, seg=10)
            m.cyl(s['white'], (x, 1.303, 1.259), (x, 1.303, 1.27), .059, seg=10)
            _profile(m, trim, [(x - .053, 1.326), (x - .004, 1.277), (x + .013, 1.294)], 1.264, 1.274)
        m.box(trim, .004, .229, 1.245, 1.372, 1.234, 1.257)
        m.box(s['glass'], .021, .212, 1.262, 1.356, 1.251, 1.261)
        m.box(trim, -.444, .151, 1.085, 1.177, 1.232, 1.267)
        for x in (-.382, -.226, -.07, .086):
            m.box(steel, x - .021, x + .021, 1.115, 1.169, 1.26, 1.28)
        m.cyl(s['yellow'], (.375, 1.213, 1.229), (.375, 1.213, 1.255), .073, seg=10)
        m.cyl(s['red'], (.375, 1.213, 1.243), (.375, 1.213, 1.302), .029, .046, seg=8)


def cart(m, s):
    paint = K.material('power_cart_enamel', '#df681c', metallic=.1, roughness=.36)
    _cart_frame(m, s, paint)
    _drawbar(m, s, paint)
    _cabinet(m, s, paint)
    _lead(m, s)
    _controls(m, s, paint)

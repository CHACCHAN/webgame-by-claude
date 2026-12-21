"""Airfield crash tender, parked with both monitors stowed. Metres, nose at -X.
The running gear outside the ends of the axles is shared by the service fleet.
"""
import prop_kit as K


def build(m, s):
    lime, white, red = s['lime'], s['white'], s['red']
    black, trim, iron = s['black'], s['trim'], s['iron']
    alloy, steel, bright = s['brushed'], s['steel'], s['chrome']
    glass, lamp, amber, stop = s['glass'], s['lamp'], s['amber'], s['stop']
    box, cyl = m.box, m.cyl

    def side(material, xy, z0, z1):
        m.loft(material, [[(x, y, z) for x, y in xy] for z in (z0, z1)])

    def end(material, zy, x0, x1):
        m.loft(material, [[(x, y, z) for z, y in zy] for x in (x0, x1)])

    def tread(a, b, y, h, back, lip):
        # Only the leading edge of the folded tread has a chamfer.
        m.loft(alloy, [[(x, y, back), (x, y, lip - .016), (x, y + .016, lip),
                        (x, y + h, lip), (x, y + h, back)] for x in (a, b)])

    def clipped(a, b, bottom, top, cut):
        return [(a + cut, bottom), (b - cut, bottom), (b, bottom + cut), (b, top - cut),
                (b - cut, top), (a + cut, top), (a, top - cut), (a, bottom + cut)]

    # Ladder frame, transfer case and axles. The inner sidewall of a tyre is at |Z| = 1.205.
    box(black, -4.78, 4.59, .70, 1.48, -1.105, 1.105)
    box(iron, -2.15, .56, .36, .87, -.76, .76, .08, 1)
    for z in (-.785, .785):
        box(trim, -4.88, 4.68, .48, .76, z - .13, z + .13)
    for x in (-3.18, 1.70, 3.22):
        cyl(trim, (x, .61, -1.205), (x, .61, 1.205), .146, seg=8)
        cyl(iron, (x, .58, -.25), (x, .58, .25), .258, seg=8)
    cyl(trim, (-3.17, .56, 0), (3.21, .56, 0), .082, seg=6)

    # Each skirt is cut all the way through for the tyres. Run the flare and its rolled
    # outer edge along that same opening, including the long shared crown on the tandem.
    def wheel_bay(a, b, apron, width):
        shoulder = [(.735, .455, .084, 0), (.735, .86, .084, .014), (.678, .987, .069, .044),
                    (.42, 1.275, .044, .069), (.283, 1.34, .012, .083)]
        curve = [(a - u, y, -dx, dy) for u, y, dx, dy in shoulder]
        curve += [(b + u, y, dx, dy) for u, y, dx, dy in reversed(shoulder)]
        side(lime, [(x, y) for x, y, _, _ in curve] + apron, 1.038, width)
        section = [(-.09, 1.086), (-.09, 1.603), (.14, 1.625),
                   (.81, 1.625), (1, 1.602), (1, width - .038)]
        m.loft(trim, [[(x + d * dx, y + d * dy, z) for d, z in section] for x, y, dx, dy in curve])
        box(s['tyre'], b + .751, b + .79, .224, .577, 1.097, 1.593)

    for sign in (-1, 1):
        with m.at(K.Matrix.Diagonal((1, 1, sign, 1))):
            wheel_bay(-3.18, -3.18, [(-1.839, .455), (-1.839, 1.455), (-4.674, 1.455),
                                     (-4.674, .99), (-4.014, .99), (-4.014, .455)], 1.479)
            wheel_bay(1.70, 3.22, [(4.188, .455), (4.622, .739), (4.622, 1.46),
                                   (-1.765, 1.46), (-1.765, .455)], 1.525)
            # Steps ahead of the front axle, the bottom tread hung on two straps.
            box(trim, -4.714, -3.959, .411, 1.064, 1.01, 1.279)
            for i, y in enumerate((.398, .698, .982)):
                z = 1.62 - .033 * i
                tread(-4.665, -3.97, y, .063, 1.19, z)
                box(trim, -4.63, -4.00, y + .052, y + .075, z - .18, z - .028)
            for x in (-4.649, -4.04):
                box(iron, x, x + .058, .415, 1.118, 1.23, 1.535)
            box(trim, -2.382, -1.83, .445, 1.251, 1.408, 1.496)
            side(iron, clipped(-2.339, -1.87, .48, 1.208, .042), 1.475, 1.512)
            for i in range(4):
                box(black, -2.295, -1.91, .652 + .124 * i, .717 + .124 * i, 1.5, 1.526)

    # The wraparound glazing follows the taper of the cab and the shallow V of its nose.
    def cab(y, nose, width, rear):
        pts = [(nose, 0), (nose + .057, width - .26), (nose + .095, width - .178),
               (nose + .238, width - .037), (nose + .321, width), (rear - .06, width),
               (rear, width - .06)]
        return [(x, y, z) for x, z in pts] + [(x, y, -z) for x, z in pts[:0:-1]]

    def wind(y):
        return -5.007 + .323 * (y - 1.56)

    def wall(y):
        return 1.51 - .058 * (y - 1.56)

    m.loft(lime, [cab(.789, -4.887, 1.095, -3.994), cab(1.034, -4.94, 1.457, -3.944),
                  cab(1.37, -5.03, 1.508, -3.944)])
    m.loft(lime, [cab(1.355, -5.036, 1.496, -1.843), cab(1.414, -5.054, 1.517, -1.843),
                  cab(1.583, -5.014, 1.51, -1.843)])
    m.loft(red, [cab(1.428, -5.071, 1.529, -1.834), cab(1.46, -5.062, 1.528, -1.834)])
    m.loft(white, [cab(1.474, -5.059, 1.528, -1.834), cab(1.568, -5.034, 1.524, -1.834)])
    m.loft(trim, [cab(y, wind(y), wall(y), -1.855) for y in (1.557, 3.323)])
    m.loft(lime, [cab(3.294, -4.521, 1.441, -1.815), cab(3.33, -4.542, 1.464, -1.804),
                  cab(3.405, -4.505, 1.447, -1.804), cab(3.45, -4.438, 1.385, -1.866)])

    def pane_x(y, z):
        return wind(y) + .047 * abs(z)

    def side_window(material, outline, over):
        m.loft(material, [[(x, y, wall(y) + t) for x, y in outline] for t in (-.012 - over, over)])

    for sign in (-1, 1):
        with m.at(K.Matrix.Diagonal((1, 1, sign, 1))):
            screen = [(.033, 1.682), (.086, 1.623), (1.137, 1.623), (1.218, 1.708),
                      (1.139, 3.123), (1.046, 3.223), (.073, 3.223), (.033, 3.179)]
            m.loft(glass, [[(pane_x(y, z) + t, y, z) for z, y in screen] for t in (.018, -.022)])
            # Narrow panes outboard of the screen wrap around to the front door posts.
            m.loft(glass, [[(wind(y) + d + t, y, wall(y) + d - .273)
                            for d, y in ((.112, 1.704), (.221, 1.784), (.221, 3.126), (.112, 3.177))]
                           for t in (.016, -.016)])
            side_window(glass, [(-4.615, 1.696), (-4.545, 1.627), (-3.968, 1.627),
                                (-3.625, 1.907), (-3.53, 2.019), (-3.53, 3.098),
                                (-3.625, 3.188), (-4.08, 3.188), (-4.165, 3.113)], .022)
            side_window(glass, [(-3.399, 2.048), (-3.33, 1.98), (-2.225, 1.98), (-2.158, 2.051),
                                (-2.158, 3.105), (-2.231, 3.188), (-3.324, 3.188), (-3.399, 3.114)], .021)
            side_window(lime, [(-3.901, 1.555), (-1.937, 1.555), (-1.937, 1.905),
                               (-3.487, 1.905), (-3.579, 1.858)], .017)
            side_window(lime, [(-2.067, 1.871), (-1.917, 1.871), (-1.917, 3.321), (-2.067, 3.321)], .018)
            # Door jamb and sliding glass, recessed paddle handle and tubular grab.
            side_window(trim, [(-3.497, 1.55), (-3.474, 1.55), (-3.474, 1.932), (-3.497, 1.932)], .027)
            side_window(trim, [(-2.873, 1.973), (-2.833, 1.973), (-2.833, 3.199), (-2.873, 3.199)], .032)
            side(trim, clipped(-4.188, -3.988, 1.228, 1.34, .02), 1.455, 1.539)
            box(steel, -4.162, -4.012, 1.282, 1.319, 1.53, 1.557)
            cyl(steel, (-3.439, 1.663, 1.592), (-3.439, 2.696, 1.532), .022, seg=8)
            for y in (1.678, 2.68):
                box(iron, -3.472, -3.405, y - .033, y + .033, wall(y) - .018, wall(y) + .086)
            side(trim, [(-4.013, 1.044), (-3.992, 1.044), (-3.904, 1.272),
                        (-3.642, 1.424), (-3.65, 1.444), (-3.925, 1.285)], 1.462, 1.516)
            side(trim, [(-3.664, 1.435), (-3.647, 1.418), (-3.475, 1.548), (-3.494, 1.567)],
                 1.475, 1.541)
            for y in (1.14, 1.36):
                box(iron, -4.649, -4.57, y - .037, y + .037, 1.421, 1.537)
            # Tucked-in two-piece mirrors, held from the header.
            cyl(trim, (-4.105, 3.283, 1.371), (-4.539, 3.214, 1.562), .042, seg=8)
            cyl(trim, (-4.53, 3.217, 1.558), (-4.539, 2.664, 1.558), .033, seg=8)
            box(trim, -4.617, -4.449, 2.385, 2.998, 1.381, 1.623, .039, 1)
            for bottom, top in ((2.42, 2.553), (2.583, 2.959)):
                box(bright, -4.47, -4.438, bottom, top, 1.409, 1.596)

            # Roof light packs, separate unlit lenses and a gutter over each door.
            box(trim, -4.18, -1.938, 3.257, 3.309, 1.362, 1.466)
            m.prism(trim, clipped(-4.374, -4.011, .548, 1.321, .073), 3.428, 3.508)
            m.prism(stop, clipped(-4.35, -4.032, .571, 1.304, .067), 3.495, 3.616)
            box(lamp, -4.363, -4.021, 3.51, 3.606, .765, .898)
            for z in (.237, 1.144):
                box(amber, -4.554 + .047 * z, -4.434, 3.33, 3.391, z - .067, z + .067)
    box(amber, -4.556, -4.466, 3.33, 3.391, -.067, .067)

    # Wipers rest just clear of the raked panes.
    for sign in (-1, 1):
        def blade(u, y, d):
            return (pane_x(y, u) - d, y, u * sign)

        cyl(black, blade(.498, 1.621, .006), blade(.498, 1.621, .077), .046, seg=8)
        cyl(trim, blade(.498, 1.615, .074), blade(.729, 1.82, .071), .018, seg=6)
        cyl(trim, blade(.206, 1.687, .053), blade(1.16, 1.935, .053), .022, seg=6)

    # Wraparound crash bar, including the bevel below the recovery eyes.
    def bumper(y, x, w):
        outline = [(x, 1.165), (x + .06, w - .183), (x + .228, w), (-4.586, w),
                   (-4.586, -w), (x + .228, -w), (x + .06, .183 - w), (x, -1.165)]
        return [(u, y, z) for u, z in outline]

    m.loft(iron, [bumper(.436, -5.051, 1.51), bumper(.57, -5.167, 1.603),
                  bumper(.828, -5.167, 1.603), bumper(.898, -5.16, 1.567)])
    m.loft(alloy, [bumper(.861, -5.194, 1.605), bumper(.907, -5.162, 1.586)])
    end(black, clipped(-.633, .633, .551, .813, .044), -5.178, -5.119)
    end(alloy, clipped(-.241, .241, .594, .775, .034), -5.19, -5.159)
    end(trim, clipped(-.161, .161, .641, .719, .025), -5.2, -5.179)
    end(trim, clipped(-.763, .763, .892, 1.339, .049), -5.043, -4.863)
    for j in range(4):
        y = .94 + j * .1
        box(iron, -5.07, -5.032, y, y + .037, -.71, .71)

    for sign in (-1, 1):
        with m.at(K.Matrix.Diagonal((1, 1, sign, 1))):
            # Lamp carriers turn in plan as the bar wraps round the corners.
            with m.at(K.move(-5.036, 0, .765) @ K.rot_y(.196)):
                end(trim, [(-.023, .957), (.036, .921), (.648, .921), (.648, 1.199),
                           (.538, 1.321), (.042, 1.321), (-.023, 1.272)], -.037, .131)
                for z in (.13, .353):
                    cyl(bright, (-.069, 1.115, z), (-.018, 1.115, z), .093, .108, seg=10)
                    cyl(lamp, (-.086, 1.115, z), (-.065, 1.115, z), .058, .071, seg=10)
                box(amber, -.06, .042, .982, 1.189, .497, .598)
                box(lamp, -.05, -.008, 1.24, 1.277, .045, .42)
            box(trim, -4.884, -4.652, .949, 1.22, 1.347, 1.495)
            box(amber, -4.836, -4.693, 1.004, 1.168, 1.483, 1.513)
            for j in range(3):
                v = .285 + .103 * j
                box(iron, -5.2, -5.155, .581, .782, v, v + .043)
            box(black, -5.178, -5.007, .579, .79, 1.271, 1.412)
            box(stop, -5.192, -5.125, .608, .759, 1.273, 1.385)
            box(black, -5.101, -4.951, .427, .587, .753, .996)
            cyl(red, (-5.124, .429, .852), (-5.054, .566, .852), .059, seg=8)
            m.torus(red, (-5.128, .414, .852), .071, .021, axis='x', seg=8, tube=5)

    # A low monitor carried crosswise in the throat above the bumper.
    cyl(iron, (-5.104, .886, .186), (-5.104, .957, .186), .094, seg=10)
    cyl(red, (-5.107, .947, .186), (-5.107, 1.141, .186), .075, seg=10)
    cyl(red, (-5.107, 1.127, .292), (-5.107, 1.127, -.11), .079, seg=10)
    cyl(steel, (-5.107, 1.127, -.087), (-5.107, 1.127, -.357), .061, .052, seg=10)
    cyl(trim, (-5.107, 1.127, -.345), (-5.107, 1.127, -.561), .076, .092, seg=10)
    cyl(iron, (-5.107, 1.127, -.388), (-5.107, 1.127, -.438), .091, seg=10)
    cyl(bright, (-5.107, 1.127, -.109), (-5.107, 1.127, -.162), .081, seg=10)
    cyl(red, (-5.171, 1.127, .186), (-5.192, 1.127, .186), .084, seg=10)

    # The tank sits between two shoulders. The roof drops behind the crew compartment
    # to leave a walkway, rising again to the full width of the cooling pack.
    box(black, -1.923, 4.532, 1.356, 3.047, -1.413, 1.413)

    def body(a, b, top, w):
        m.loft(lime, [[(x, y, z) for x, z in clipped(a + d, b - d, -w + d, w - d, .072)]
                      for y, d in ((1.379, .028), (1.434, 0), (top - .093, 0),
                                   (top - .032, .035), (top, .103))])

    body(-1.775, .863, 3.219, 1.516)
    body(.883, 2.445, 3.25, 1.516)
    body(2.464, 4.667, 3.376, 1.533)

    def shutters(doors, count):
        # Corrugated aluminium curtain in dark guides. The short lip between slats
        # throws the horizontal shadow even in a uniform colour.
        a, b = doors[0][0], doors[-1][1]
        bottom = 1.694
        top = bottom + count * .082
        box(black, a - .047, b + .047, bottom - .05, top + .044, 1.482, 1.534)
        yz = [(bottom, 1.51), (bottom, 1.551)]
        for i in range(count):
            y = bottom + .082 * i
            yz.extend(((y + .052, 1.554), (y + .068, 1.535), (y + .082, 1.551)))
        yz.append((top, 1.51))
        m.loft(alloy, [[(x, y, z) for y, z in yz] for x in (a, b)])
        # Adjacent shutters share the extrusion behind the centre post.
        for left, right in zip(doors, doors[1:]):
            box(lime, left[1] + .023, right[0] - .023, bottom - .068, top + .077, 1.473, 1.573)
        for left, right in doors:
            for x in (left - .037, right + .002):
                box(steel, x, x + .035, bottom - .038, top + .025, 1.512, 1.584)
            box(steel, left - .054, right + .054, top + .016, top + .06, 1.493, 1.594)
            box(trim, left, right, bottom - .03, bottom + .054, 1.504, 1.56)
            box(bright, left + .031, right - .031, bottom + .061, bottom + .092, 1.58, 1.616)
            for x in (left + .095, right - .095):
                box(iron, x - .045, x + .045, bottom + .007, bottom + .097, 1.526, 1.598)

    def inlet(x, y, r, cap):
        cyl(black, (x, y, 1.522), (x, y, 1.551), 1.28 * r, seg=10)
        cyl(steel, (x, y, 1.544), (x, y, 1.602), r, seg=10)
        cyl(cap, (x, y, 1.589), (x, y, 1.614), .83 * r, seg=8)
        box(alloy, x - 1.09 * r, x + 1.09 * r, y - .018, y + .018, 1.576, 1.624)

    for sign in (-1, 1):
        with m.at(K.Matrix.Diagonal((1, 1, sign, 1))):
            # Reflective belt below the shutters continues around the cab.
            for a, b, z in ((-1.719, .834, 1.526), (.919, 2.393, 1.526), (2.519, 4.593, 1.543)):
                box(red, a, b, 1.428, 1.46, 1.494, max(1.535, z))
                box(white, a, b, 1.474, 1.568, 1.494, z)
            shutters([(-1.573, -.382), (-.214, .672)], 14)
            shutters([(1.054, 2.254)], 10)
            # Pressure gauges, valve handles and capped connections. The
            # running board continues under the next locker.
            box(iron, -1.688, -.312, .564, 1.358, 1.473, 1.539)
            inlet(-1.359, .866, .165, trim)
            inlet(-.897, .866, .099, red)
            inlet(-.541, .866, .099, alloy)
            box(black, -1.618, -.393, 1.122, 1.321, 1.536, 1.558)
            for x, lean in ((-1.47, -.015), (-1.242, .028)):
                cyl(steel, (x, 1.219, 1.536), (x, 1.219, 1.583), .08, seg=10)
                cyl(white, (x, 1.219, 1.575), (x, 1.219, 1.59), .062, seg=10)
                side(black, [(x - .013, 1.205), (x + lean, 1.268), (x + .012, 1.206)], 1.585, 1.597)
            for x in (-.88, -.556):
                cyl(alloy, (x, 1.219, 1.536), (x, 1.219, 1.58), .06, seg=8)
                box(red, x - .092, x + .092, 1.195, 1.244, 1.57, 1.614)
            box(alloy, -1.706, -.282, 1.34, 1.393, 1.495, 1.607)
            box(trim, -.234, .806, .564, 1.358, 1.477, 1.542)
            side(lime, clipped(-.204, .776, .592, 1.331, .04), 1.519, 1.56)
            box(iron, .078, .484, 1.16, 1.262, 1.548, 1.58)
            box(steel, .099, .463, 1.202, 1.242, 1.571, 1.6)
            box(trim, -1.736, .886, .394, .563, 1.29, 1.543)
            tread(-1.772, .899, .437, .083, 1.354, 1.617)
            box(amber, .508, .75, .45, .51, 1.609, 1.625)

            # Lock dogs along the heel of the lower service door.
            for x in (-.062, .639):
                box(alloy, x - .082, x + .082, .59, .65, 1.537, 1.582)
            # Rubber seal between the water tank and engine hood.
            box(trim, 2.433, 2.467, 1.575, 3.112, 1.384, 1.457)
            # Louver blades sit in the inclined mouth of the side intake.
            side(black, [(2.598, 1.957), (4.459, 1.957), (4.459, 3.12), (2.956, 3.12)], 1.491, 1.547)
            for j in range(10):
                y = 1.985 + j * .112
                x = 2.665 + j * .0346
                m.loft(iron, [[(a, y, 1.586), (a, y + .026, 1.599),
                               (a, y + .082, 1.541), (a, y + .041, 1.535)] for a in (x, 4.431)])
            box(trim, 3.641, 3.688, 1.936, 3.138, 1.523, 1.61)
            for x in (2.84, 4.204):
                box(trim, x - .109, x + .109, 1.733, 1.823, 1.517, 1.548)
                box(alloy, x - .085, x + .085, 1.778, 1.809, 1.543, 1.567)
            # Service flap aft of the wheels.
            side(iron, clipped(4.063, 4.557, .818, 1.345, .04), 1.505, 1.543)
            box(trim, 4.18, 4.437, 1.174, 1.27, 1.529, 1.574)
            box(stop, 4.324, 4.533, .855, .922, 1.533, 1.56)
            for x, y in ((-1.257, 2.999), (1.642, 2.986), (4.34, 3.196)):
                box(trim, x - .167, x + .167, y - .072, y + .072, 1.464, 1.559)
                box(stop if x > 4 else lamp, x - .132, x + .132, y - .046, y + .046, 1.541, 1.577)

    # Rear cooling pack, lamps, tow beam and full-width step.
    end(black, clipped(-1.219, 1.219, 1.887, 3.177, .046), 4.565, 4.692)
    for j in range(11):
        y = 1.925 + .11 * j
        side(iron, [(4.68, y + .048), (4.737, y), (4.746, y + .036), (4.68, y + .085)], -1.184, 1.184)
    for z in (-.572, .572):
        box(trim, 4.653, 4.762, 1.871, 3.195, z - .026, z + .026)
    end(iron, clipped(-1.513, 1.513, .456, .767, .068), 4.318, 4.872)
    m.prism(alloy, clipped(4.493, 4.98, -1.563, 1.563, .076), .746, .815)
    box(black, 4.823, 4.914, .47, .732, -.388, .388)
    box(steel, 4.873, 4.968, .481, .597, -.102, .102)
    end(lime, clipped(-1.464, 1.464, .798, 1.874, .077), 4.558, 4.696)
    for sign in (-1, 1):
        with m.at(K.Matrix.Diagonal((1, 1, sign, 1))):
            end(trim, clipped(1.11, 1.445, .906, 1.755, .051), 4.617, 4.738)
            for j, lens in enumerate((stop, lamp, amber, stop)):
                y = .956 + .191 * j
                end(lens, clipped(1.158, 1.398, y, y + .166, .02), 4.725, 4.766)
            box(black, 4.575, 4.704, 2.825, 3.21, 1.264, 1.475)
            box(stop, 4.679, 4.739, 2.867, 3.184, 1.285, 1.45)
            box(white, 4.843, 4.884, .556, .671, .797, 1.412)

    # Two continuous chevrons below, two pairs of bands clipped by the grille above.
    for h in (1.02, 1.496):
        w = h - .854
        end(red, [(-w, .854), (0, h), (w, .854), (w + .238, .854), (0, h + .238), (-w - .238, .854)],
            4.688, 4.707)
    for sign in (-1, 1):
        for h in (1.972, 2.448):
            z = 1.086 * sign
            a = (h - 1.818) * sign
            end(red, [(a, 1.818), (z, h - 1.086), (z, h - .848), (a + sign * .238, 1.818)], 4.688, 4.707)

    # Bottom step under the bumper. The two stiles turn down onto the roof walk.
    box(steel, 4.684, 4.979, .283, .345, -1.149, -.6, .019, 1)
    box(black, 4.726, 4.959, .332, .354, -1.072, -.677)
    for z in (-1.093, -.655):
        side(iron, [(4.781, .313), (4.925, .313), (4.852, .64), (4.676, .64)], z - .024, z + .024)
    for z in (-1.083, -.665):
        path = [(4.909, .784, z), (4.909, 3.455, z), (4.851, 3.559, z),
                (4.751, 3.606, z), (4.501, 3.606, z), (4.426, 3.534, z), (4.426, 3.347, z)]
        m.sweep(steel, path, K.circle_pts(0, 0, .028, 6), up=(0, 0, 1))
        for y in (1.508, 3.161):
            box(iron, 4.632, 4.912, y - .036, y + .036, z - .039, z + .039)
    for j in range(8):
        y = 1.096 + .305 * j
        box(alloy, 4.881, 4.949, y, y + .044, -1.085, -.663)

    # Roof monitor. A bifurcated waterway feeds the trunnions on either side of
    # the moving head. Its axis is a little above horizontal in the travel cradle.
    pivot = -2.984
    m.lathe(trim, [(.377, 3.437), (.377, 3.5), (.314, 3.55)], seg=12, cx=pivot)
    m.lathe(red, [(.288, 3.53), (.288, 3.586), (.162, 3.623), (.156, 3.763)], seg=12, cx=pivot)
    for sign in (-1, 1):
        path = [(pivot, y, z * sign) for y, z in ((3.715, .034), (3.715, .197),
                                                 (3.752, .264), (3.817, .3), (3.975, .3))]
        m.sweep(red, path, K.circle_pts(0, 0, .091, 8), up=(1, 0, 0))
        cyl(red, (pivot, 3.973, sign * .132), (pivot, 3.973, sign * .42), .132, seg=10)
        cyl(alloy, (pivot, 3.973, sign * .414), (pivot, 3.973, sign * .455), .081, seg=8)
    with m.at(K.move(pivot, 3.973, 0) @ K.rot_z(-.064)):
        # Elevation actuator and work light follow the barrel.
        cyl(iron, (-.71, -.156, 0), (-.124, -.247, 0), .058, seg=8)
        cyl(bright, (-1.156, -.087, 0), (-.68, -.16, 0), .033, seg=8)
        box(trim, -.541, -.344, -.08, .072, -.31, -.082)
        cyl(iron, (-.613, 0, -.295), (-.338, 0, -.295), .119, .093, seg=10)
        cyl(lamp, (-.628, 0, -.295), (-.593, 0, -.295), .093, seg=10)
        with m.at(K.rot_z(K.math.pi / 2)):
            m.lathe(red, [(.115, -.224), (.177, -.137), (.177, .164), (.128, .342), (.125, .477)], seg=12)
            m.lathe(steel, [(.153, .45), (.153, .52), (.114, .546), (.091, 1.468)], seg=12)
            m.lathe(red, [(.135, 1.329), (.135, 1.402), (.116, 1.421), (.145, 1.639)], seg=12)
            m.lathe(trim, [(.157, 1.608), (.157, 1.7), (.133, 1.72), (.166, 1.868),
                           (.166, 1.934), (.105, 1.934), (.093, 1.76)], seg=12)
            m.lathe(black, [(.086, 1.752), (.096, 1.792)], seg=12)

    # Short radio aerial behind the light bar.
    cyl(trim, (-2.159, 3.433, -.933), (-2.159, 3.568, -.933), .072, .037, seg=8)
    cyl(iron, (-2.159, 3.558, -.933), (-2.074, 4.089, -.933), .018, .008, seg=6)

    # Non-slip roof walks. Keep the ladder side open to the tank hatch and stow
    # the two suction hoses opposite it, strapped to the same pair of saddles.
    box(iron, -1.685, 2.396, 3.182, 3.268, -1.336, 1.332)
    box(alloy, 2.557, 4.58, 3.308, 3.397, -1.362, 1.36)
    for sign in (-1, 1):
        with m.at(K.Matrix.Diagonal((1, 1, sign, 1))):
            box(steel, -1.658, 2.366, 3.22, 3.311, 1.222, 1.351)
            rail = [(-1.54, 3.286, 1.283), (-1.54, 3.53, 1.283), (-1.478, 3.59, 1.283),
                    (4.076, 3.59, 1.283), (4.127, 3.537, 1.283), (4.127, 3.373, 1.283)]
            m.sweep(steel, rail, K.circle_pts(0, 0, .026, 6), up=(0, 0, 1))
            for x, y in ((-.27, 3.287), (1.053, 3.287), (2.655, 3.375)):
                box(alloy, x - .023, x + .023, y, 3.6, 1.261, 1.305)

    for x in (-1.125, 1.775):
        box(iron, x - .066, x + .066, 3.254, 3.398, .542, 1.146)
        box(steel, x - .04, x + .04, 3.332, 3.554, .569, 1.121, .023, 1)
    for z in (.715, .992):
        cyl(trim, (-1.516, 3.442, z), (2.155, 3.442, z), .095, seg=10)
        for x in (-1.59, 2.092):
            cyl(steel, (x, 3.442, z), (x + .144, 3.442, z), .108, seg=10)
            cyl(black, (x - .011, 3.442, z), (x + .155, 3.442, z), .073, seg=10)
    m.prism(alloy, clipped(-.434, .546, -.557, .35, .104), 3.211, 3.356)
    m.prism(trim, clipped(-.451, .563, -.574, .367, .105), 3.339, 3.405)
    for x in (-.332, .433):
        box(steel, x - .045, x + .045, 3.295, 3.434, -.601, -.474)
    box(iron, 2.705, 4.198, 3.362, 3.416, -.412, .412)
    for j in range(8):
        x = 2.765 + j * .178
        box(trim, x, x + .106, 3.408, 3.444, -.38, .38)
    m.lathe(iron, [(.185, 3.356), (.185, 3.46), (.118, 3.50), (.114, 3.698),
                   (.089, 3.698), (.086, 3.482)], seg=10, cx=3.84, cz=.832)
    cyl(black, (3.84, 3.47, .832), (3.84, 3.617, .832), .095, seg=10)

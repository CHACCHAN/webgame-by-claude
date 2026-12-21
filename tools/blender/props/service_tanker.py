"""Apron refueller. Metres, front -X, up +Y. The host supplies the wheels and builds the mesh."""
import prop_kit as K


def _loft(m, mat, rings, bands=(), end=None):
    """Paint complete courses of a closed loft or just its last cap, without a second skin."""
    faces = m.bm.faces
    first = len(faces)
    m.loft(mat, rings)
    # M.loft adds one row of quads per interval, then its two caps. Local row numbers
    # still work when the caller places the whole vehicle under a transform.
    n = len(rings[0])
    faces.ensure_lookup_table()
    for row, paint in bands:
        index = m.slot(paint)
        start = first + row * n
        for f in faces[start:start + n]:
            f.material_index = index
    if end is not None:
        faces[len(faces) - 1].material_index = m.slot(end)


def _tank(m, s):
    # Dished heads with a rolled seam. The centre band is paint on the same cylinder.
    head = [(0, .355), (.041, .84), (.109, 1.142), (.152, 1.246),
            (.211, 1.315), (.298, 1.35), (.33, 1.36), (.372, 1.36), (.39, 1.35)]
    end = [(-4 + dx, r) for dx, r in head]
    # Two stainless hold-down bands pass over the outer cradles.
    end += [(-2.58, 1.35), (-2.567, 1.368), (-2.49, 1.368), (-2.477, 1.35)]
    profile = end + [(0, 1.35), (1.2, 1.35)] + [(1.2 - x, r) for x, r in reversed(end)]
    bands = [(len(end), s['red'])]
    for row in (6, 10):
        bands.extend([(row, s['steel']), (2 * len(end) - row, s['steel'])])
    _loft(m, s['white'], [[(x, 2.1 + y, z) for y, z in K.circle_pts(0, 0, r, 40)]
                          for x, r in profile], bands)


def _frame(m, s):
    iron, trim = s['iron'], s['trim']
    for z in (-.49, .49):
        m.box(iron, -7.19, 5.36, .425, .695, z - .076, z + .076)
    for x in (-6.94, -4.22, 1.64, 4.69):
        m.box(trim, x - .07, x + .07, .49, .678, -.94, .94)
    m.box(trim, -6.91, -4.35, .43, 1.29, -.89, .89)
    # Cradle webs follow the belly of the tank down to the frame rails.
    for x in (-2.53, -.36, 1.56, 3.73):
        # The two forward webs end inboard of the filter and locker on the right.
        reach = [(-.64, .924)] if x < 0 else [(-.69, .95), (-.94, 1.16)]
        lip = [(reach[-1][0], .663), (.94, .663), (.94, 1.16), (.69, .95), (.46, .844),
               (.24, .786), (0, .76), (-.24, .786), (-.46, .844)] + reach
        m.loft(iron, [[(u, y, z) for z, y in lip] for u in (x - .095, x + .095)])
    for x in (-5.65, 2.45, 3.9):
        m.cyl(iron, (x, .53, -1.07), (x, .53, 1.07), .091, seg=8)
        if x > 0:
            m.cyl(trim, (x, .53, -.22), (x, .53, .22), .212, seg=10)
    m.cyl(iron, (-4.55, .472, 0), (3.9, .52, 0), .073, seg=7)


def _rear_wing(m, s):
    # An unbroken rolled lip over the tandem, with a rubber flap hanging from the trailing edge.
    shape = [(1.77, .54), (1.77, .818), (1.88, 1.015), (2.05, 1.156), (2.22, 1.195),
             (4.14, 1.195), (4.3, 1.156), (4.47, 1.015), (4.58, .818), (4.58, .54)]
    inset = [(.06, 0), (.06, -.018), (.047, -.04), (.025, -.057), (0, -.065),
             (0, -.065), (-.025, -.057), (-.047, -.04), (-.06, -.018), (-.06, 0)]
    m.loft(s['brushed'], [[(x, y, .996), (x, y, 1.388), (x + .23 * dx, y + .23 * dy, 1.425),
                           (x + dx, y + dy, 1.425), (x + dx, y + dy, .996)]
                          for (x, y), (dx, dy) in zip(shape, inset)])
    liner = [(1.81, .572), (1.81, .786), (2.093, 1.146), (4.244, 1.146), (4.55, .785), (4.55, .572)]
    m.loft(s['trim'], [[(x, y, z) for x, y in liner] for z in (.952, 1.035)])
    m.box(s['trim'], 4.543, 4.572, .185, .647, .979, 1.398)
    m.box(s['iron'], 4.565, 4.59, .46, .51, .987, 1.391)
    for x in (2.45, 3.9):
        m.box(s['iron'], x - .16, x + .16, .415, .772, .586, .958)


def _cab(m, s):
    white = s['white']

    def plan(x, back, width, r, y):
        return [(u, y, z) for u, z in K.rounded_rect((x + back) / 2, 0, back - x, 2 * width, r, 2)]

    # Cab-over tilt cab. A break under the glass leads into the sloping pillars.
    m.loft(white, [plan(x, -4.32, w, r, y) for x, w, r, y in (
        (-7.086, 1.266, .15, 1.143), (-7.12, 1.30, .157, 1.176),
        (-7.12, 1.30, .157, 1.757), (-7.105, 1.30, .157, 1.815),
        (-6.877, 1.30, .157, 2.955), (-6.868, 1.278, .158, 3.001))])
    m.loft(white, [plan(x, back, w, r, y) for x, back, w, r, y in (
        (-6.987, -4.295, 1.319, .156, 2.959), (-6.987, -4.295, 1.319, .156, 2.993),
        (-6.947, -4.313, 1.30, .17, 3.035), (-6.833, -4.365, 1.233, .2, 3.102),
        (-6.74, -4.42, 1.17, .205, 3.125))])
    m.loft(white, [plan(-7.105, -6.883, 1.286, .083, y) for y in (.712, 1.207)])

    def pane(width, height, radius, off):
        return [(-7.105 + .2 * (y - 1.815) - off, y, z)
                for z, y in K.rounded_rect(0, 2.377, width, height, radius, 2)]

    _loft(m, s['trim'], [pane(2.322, 1.066, .116, -.025), pane(2.322, 1.066, .116, .043),
                         pane(2.225, .968, .078, .043)], end=s['glass'])
    spine = [(-7.169, -.019), (-7.169, .019), (-7.14, .019), (-7.14, -.019)]
    m.loft(s['trim'], [[(x + .2 * (y - 1.815), y, z) for x, z in spine] for y in (1.858, 2.895)])


def _door(m, s):
    # Door shut line runs into the front wheel opening. Deep corner glass over the steps.
    door = [(-6.883, 1.232), (-6.83, 1.17), (-5.198, 1.17), (-5.132, 1.239),
            (-5.132, 2.843), (-5.214, 2.918), (-6.594, 2.918), (-6.67, 2.849), (-6.883, 1.812)]
    _loft(m, s['iron'], [[(x, y, 1.294) for x, y in door], [(x, y, 1.312) for x, y in door],
                         [(x + (.012 if x < -6 else -.012), y + (.012 if y < 2 else -.012), 1.312)
                          for x, y in door]], end=s['white'])
    window = [(-6.788, 1.764), (-6.747, 1.705), (-6.645, 1.705), (-6.153, 1.9),
              (-5.309, 1.9), (-5.248, 1.95), (-5.248, 2.746), (-5.315, 2.814),
              (-6.52, 2.814), (-6.588, 2.744)]
    _loft(m, s['trim'], [[(x, y, 1.305) for x, y in window], [(x, y, 1.338) for x, y in window],
                         [(x + (.042 if x < -6.35 else -.042), y + (.04 if y < 2 else -.04), 1.338)
                          for x, y in window]], end=s['glass'])
    m.box(s['trim'], -6.342, -6.31, 1.851, 2.799, 1.33, 1.35)
    m.box(s['trim'], -5.495, -5.222, 1.635, 1.74, 1.302, 1.334)
    m.box(s['chrome'], -5.47, -5.244, 1.683, 1.729, 1.328, 1.376)
    # Three recessed treads. Keep the footwell open between the bumper and the arch.
    m.box(s['iron'], -6.957, -6.302, .378, 1.159, .82, 1.079)
    for i in range(3):
        y = .367 + i * .268
        m.box(s['steel'], -6.949, -6.294, y, y + .049, 1.016, 1.405 - i * .018)
    for x in (-6.946, -6.365):
        m.box(s['white'], x, x + .069, .393, 1.158, 1.022, 1.36)
    # The inner wheelhouse sits behind the sidewall. A pressed flare returns into the cab.
    m.box(s['trim'], -6.294, -4.978, .506, 1.19, .81, 1.03)
    m.box(s['white'], -5.008, -4.348, .561, 1.176, .832, 1.286, .028, 1)
    m.box(s['trim'], -5.047, -5.005, .228, .716, 1.012, 1.394)
    arch = [(-.666, .51, -1, 0), (-.666, .758, -1, .33), (-.50, 1.038, -.73, .7),
            (-.29, 1.185, -.32, 1), (-.22, 1.2, 0, 1)]
    arch += [(-x, y, -u, v) for x, y, u, v in reversed(arch)]
    m.loft(s['white'], [[(-5.65 + x + u * k, y + v * k, z)
                         for z, k in ((1, 0), (1.383, 0), (1.422, -.031), (1.422, -.079), (1, -.079))]
                        for x, y, u, v in arch])


def _nose(m, s):
    # Shutter blades stand proud of a recessed radiator. The insert follows the face of the tilt cab.
    def surround(x, w, h, r):
        return [(x, y, z) for z, y in K.rounded_rect(0, 1.252, w, h, r, 1)]

    _loft(m, s['iron'], [surround(-7.078, 1.442, .859, .08), surround(-7.171, 1.442, .859, .08),
                         surround(-7.2, 1.39, .808, .062), surround(-7.2, 1.316, .736, .049),
                         surround(-7.153, 1.295, .718, .045)],
          [(1, s['steel']), (2, s['chrome'])], s['black'])
    for z in (-.425, -.145, .145, .425):
        m.box(s['iron'], -7.169, -7.142, .89, 1.615, z - .013, z + .013)
    for k in range(8):
        y = .935 + k * .09
        m.loft(s['brushed'], [[(-7.18, y - .013, z), (-7.18, y + .012, z),
                              (-7.151, y + .026, z), (-7.151, y, z)] for z in (-.661, .661)])
    m.box(s['trim'], -7.212, -6.993, .351, .746, -1.283, 1.283)
    # Folded bumper wraps past the corners, leaving the bottom step clear.
    bumper = [(-7.282, -1.19), (-7.236, -1.354), (-6.997, -1.354), (-6.997, 1.354),
              (-7.236, 1.354), (-7.282, 1.19)]
    m.stack_rings(s['white'], bumper, [(.315, .975), (.346, 1), (.64, 1), (.668, .978)])
    m.box(s['trim'], -7.163, -7.103, 1.711, 1.756, -1.1, 1.1)
    for z in (-1.04, -.235, 0, .235, 1.04):
        m.box(s['trim'], -6.872, -6.638, 3.07, 3.146, z - .065, z + .065)
        m.prism(s['amber'], K.rounded_rect(-6.793, z, .186, .102, .025, 1), 3.13, 3.206, scale1=.78)
    m.cyl(s['trim'], (-5.45, 3.107, 0), (-5.45, 3.178, 0), .14, seg=10)
    m.lathe(s['amber'], [(.114, 3.16), (.098, 3.307), (.077, 3.329)], 10, cx=-5.45)


def _fittings(m, s):
    # Each headlight has a pressed rim, two sealed beams and a separate turn signal.
    m.box(s['iron'], -7.183, -7.075, .842, 1.142, .763, 1.233, .023, 1)
    for z in (.899, 1.097):
        _loft(m, s['chrome'], [[(x, y, u) for u, y in K.rounded_rect(z, .983, w, h, .023, 1)]
                               for x, w, h in ((-7.159, .188, .168), (-7.2, .188, .168), (-7.217, .155, .139))],
              end=s['lamp'])
    # A continuous lens round the corner, with a thin silver border.
    corner = [(-7.154, .963), (-7.154, 1.167), (-7.1, 1.282), (-6.987, 1.334),
              (-6.914, 1.334), (-6.914, 1.267), (-7.071, 1.174), (-7.071, .963)]
    m.prism(s['brushed'], corner, 1.271, 1.4)
    m.prism(s['amber'], [(x - .018, z + .013) for x, z in corner], 1.286, 1.384)
    # Tow pin pockets, bolt heads and a rubber skirt under the bumper.
    m.box(s['trim'], -7.287, -7.205, .257, .336, .617, 1.146)
    m.box(s['trim'], -7.305, -7.241, .398, .543, .344, .594, .019, 1)
    m.box(s['brushed'], -7.32, -7.298, .457, .509, .357, .574)
    for z in (.719, 1.095):
        m.cyl(s['brushed'], (-7.274, .484, z), (-7.303, .484, z), .026, seg=6)
    # Parked wiper blade and arm, at different offsets from the sloped glass.
    m.cyl(s['trim'], (-7.096, 1.79, .881), (-7.199, 1.79, .881), .041, seg=7)
    m.cyl(s['trim'], (-7.188, 1.79, .881), (-7.137, 2.013, .556), .018, seg=6)
    m.cyl(s['trim'], (-7.132, 1.963, .122), (-7.113, 2.058, .988), .019, seg=6)
    # Upright two-piece mirrors, supported at both ends.
    for y, x, dy in ((1.851, -6.894, .065), (2.723, -6.653, -.054)):
        m.cyl(s['brushed'], (x, y, 1.267), (-6.881, y + dy, 1.494), .022, seg=6)
    m.box(s['trim'], -6.946, -6.813, 1.877, 2.713, 1.391, 1.606, .03, 1)
    for y, h in ((2.018, .197), (2.401, .501)):
        m.box(s['chrome'], -6.837, -6.805, y - h / 2, y + h / 2, 1.404, 1.592)
    # A grab iron, intake grille and latch behind each door.
    m.box(s['black'], -4.89, -4.519, 1.476, 2.111, 1.285, 1.312)
    for i in range(7):
        y = 1.515 + .085 * i
        m.box(s['brushed'], -4.872, -4.538, y, y + .034, 1.303, 1.333)
    m.sweep(s['steel'], [(-5.04, y, z) for y, z in ((1.397, 1.278), (1.397, 1.375), (1.427, 1.403),
                                                     (2.42, 1.403), (2.45, 1.375), (2.45, 1.278))],
            K.circle_pts(0, 0, .02, 6), up=(1, 0, 0))
    m.box(s['iron'], -4.803, -4.575, .899, .988, 1.27, 1.312)
    m.box(s['steel'], -4.764, -4.615, .94, .973, 1.3, 1.335)


def _deck(m, s):
    steel, dull, iron = s['steel'], s['brushed'], s['iron']
    # Two inspection covers and their over-centre bars, between the low protection rails.
    for x in (-.94, 2.14):
        m.lathe(dull, [(.296, 3.392), (.296, 3.509), (.354, 3.517), (.354, 3.553), (.31, 3.572)],
                14, cx=x)
        m.box(steel, x - .38, x + .38, 3.556, 3.604, -.043, .043)
        for a in (x - .357, x + .357):
            m.box(iron, a - .036, a + .036, 3.498, 3.579, -.055, .055)
    for z in (-.415, .415):
        m.box(dull, -3.5, 4.708, 3.343, 3.516, z - .022, z + .022)
    # Walkway on the ladder side, with the guard folded for transport.
    m.box(steel, -3.396, 5.039, 3.356, 3.397, .393, .94)
    for x in (-3.286, -1.52, .28, 2.1, 3.869, 4.728):
        m.loft(dull, [[(u, 3.28, .53), (u, 3.102, .858), (u, 3.37, .93), (u, 3.37, .53)]
                      for u in (x - .026, x + .026)])
    for x in (-3.254, -.946, 1.362, 3.67):
        m.box(iron, x - .046, x + .046, 3.37, 3.461, .85, .924)
        m.cyl(steel, (x, 3.443, .887), (x + .955, 3.548, .887), .019, seg=6)
    m.cyl(steel, (-2.53, 3.547, .887), (4.838, 3.547, .887), .024, seg=6)


def _ladder(m, s):
    # Stiles curve forward to give two handholds as the rungs meet the walkway.
    for z in (.322, .831):
        m.sweep(s['steel'], [(x, y, z) for x, y in (
            (5.403, .618), (5.403, 3.165), (5.364, 3.278), (5.169, 3.499), (5.034, 3.564),
            (4.752, 3.564), (4.682, 3.494), (4.682, 3.363))],
            [(-.031, -.019), (.031, -.019), (.031, .019), (-.031, .019)], up=(0, 0, 1))
        for y in (1.536, 2.739):
            m.box(s['brushed'], 4.873, 5.407, y - .03, y + .03, z - .014, z + .014)
    for i in range(8):
        y = .876 + .311 * i
        m.box(s['brushed'], 5.376, 5.445, y, y + .039, .312, .841)


def _tail(m, s):
    m.box(s['iron'], 4.721, 5.503, .438, .687, -1.331, 1.331)
    m.box(s['steel'], 4.654, 5.592, .657, .715, -1.373, 1.373)
    m.box(s['white'], 5.334, 5.586, .297, .515, -1.369, 1.369, .04, 1)
    for side in (-1, 1):
        with m.at(K.Matrix.Diagonal((1, 1, side, 1))):
            m.box(s['trim'], 5.123, 5.476, .704, .966, .869, 1.378, .024, 1)
            for z, colour in ((.962, 'lamp'), (1.124, 'stop'), (1.286, 'stop')):
                _loft(m, s['brushed'], [[(x, y, u) for y, u in K.circle_pts(.832, z, r, 10)]
                                        for x, r in ((5.453, .076), (5.491, .076), (5.51, .063))], end=s[colour])
            m.box(s['stop'], 4.958, 5.193, .498, .592, 1.32, 1.364)
            m.box(s['red'], 5.375, 5.549, .35, .46, 1.355, 1.38)
            for z in (.227, .938):
                m.box(s['red'], 5.576, 5.6, .374, .437, z, z + .311)
    for z in (-.18, 0, .18):
        m.box(s['stop'], 5.494, 5.528, .551, .608, z - .049, z + .049)


def _pump(m, s):
    # Open metering bay. The upper back is shallow where it meets the barrel.
    iron, dull, steel = s['iron'], s['brushed'], s['steel']
    m.box(iron, -3.813, -1.854, .396, .693, .511, 1.234)
    m.box(s['trim'], -3.825, -1.83, .438, 1.379, 1.081, 1.221)
    m.box(s['white'], -3.896, -1.777, 1.35, 1.454, 1.112, 1.463, .025, 1)
    m.box(steel, -3.864, -1.804, .371, .455, .916, 1.448)
    for x in (-3.853, -1.889):
        m.box(s['white'], x, x + .074, .411, 1.386, 1.006, 1.417)
    m.box(dull, -3.755, -1.928, .897, 1.336, 1.19, 1.275)
    # Pressure gauges with polished rims, and the meter's recessed readout.
    for x, scale, slope in ((-3.542, .101, -.53), (-3.263, .084, .33)):
        _loft(m, iron, [[(u, y, z) for u, y in K.circle_pts(x, 1.131, r * scale, 12)]
                        for z, r in ((1.255, 1), (1.341, 1), (1.356, .81), (1.34, .77))],
              [(1, s['chrome'])], s['lamp'])
        m.cyl(s['trim'], (x, 1.116, 1.343), (x + .054 * slope, 1.178, 1.343), .008, seg=4)
    m.box(iron, -2.975, -2.36, .96, 1.28, 1.24, 1.345, .021, 1)
    m.box(s['black'], -2.908, -2.417, 1.073, 1.211, 1.336, 1.357)
    m.box(steel, -2.85, -2.481, .999, 1.024, 1.33, 1.376)
    m.cyl(s['yellow'], (-2.149, 1.123, 1.26), (-2.149, 1.123, 1.31), .082, seg=10)
    m.cyl(s['red'], (-2.149, 1.123, 1.302), (-2.149, 1.123, 1.374), .031, .048, seg=10)
    # Manifold, two capped couplings and their isolation levers.
    m.cyl(steel, (-3.651, .663, 1.249), (-1.864, .663, 1.249), .077, seg=10)
    for x in (-3.573, -2.5, -2.045):
        m.cyl(iron, (x - .033, .663, 1.249), (x + .033, .663, 1.249), .099, seg=8)
    for x in (-3.389, -2.702):
        _loft(m, steel, [[(u, y, z) for u, y in K.circle_pts(x, .669, r, 10)]
                         for z, r in ((1.215, .099), (1.342, .099), (1.36, .119),
                                      (1.413, .119), (1.437, .093))], [(2, iron)], s['trim'])
        m.box(dull, x - .071, x + .071, .649, .689, 1.429, 1.461)
        m.cyl(iron, (x, .737, 1.274), (x, .842, 1.274), .037, seg=6)
        m.box(s['red'], x - .055, x + .211, .82, .857, 1.249, 1.305)


def _delivery(m, s):
    # The hose doubles back twice in its rack. Sweep in the
    # XY plane so the round section does not twist at the vertical tangents.
    steel, dull, iron = s['steel'], s['brushed'], s['iron']
    m.box(iron, -1.978, 1.577, .469, .659, .501, 1.111)
    m.box(s['white'], -1.858, 1.648, .383, .493, .989, 1.441)
    m.box(iron, -1.816, 1.573, .483, .989, .989, 1.169)
    m.box(steel, -1.812, 1.61, 1.18, 1.254, 1.012, 1.386)
    for x in (-1.027, -.281, 1.057):
        m.box(dull, x - .044, x + .044, .472, 1.207, 1.059, 1.239)
        m.box(steel, x - .039, x + .039, .453, 1.208, 1.341, 1.392)
    path = [(-1.935, .568), (1.079, .568), (1.234, .568), (1.37, .605),
            (1.469, .704), (1.505, .839), (1.469, .974), (1.37, 1.073),
            (1.234, 1.11), (1.079, 1.11), (-1.287, 1.11), (-1.426, 1.11),
            (-1.521, 1.084), (-1.59, 1.015), (-1.616, .92), (-1.59, .825),
            (-1.521, .756), (-1.426, .73), (-1.287, .73), (.31, .73)]
    m.sweep(s['tyre'], [(x, y, 1.29) for x, y in path], K.circle_pts(0, 0, .063, 8), up=(0, 0, 1))
    # Coupler in its clip, capped and latched.
    m.cyl(steel, (.224, .73, 1.29), (.415, .73, 1.29), .078, .097, seg=8)
    m.cyl(dull, (.379, .73, 1.29), (.843, .73, 1.29), .129, seg=10)
    m.cyl(iron, (.748, .73, 1.29), (.902, .73, 1.29), .15, seg=10)
    m.box(s['yellow'], .456, .713, .808, .894, 1.282, 1.367)
    m.box(steel, .355, .72, .561, .633, 1.134, 1.39)
    for x in (-1.652, -.58, .482):
        m.box(s['red'], x, x + .411, .414, .468, 1.426, 1.449)
    m.box(s['amber'], 1.419, 1.568, .404, .474, 1.425, 1.46)


def _locker(m, s):
    steel, dull, iron = s['steel'], s['brushed'], s['iron']
    m.box(iron, -3.95, 1.636, .422, .606, .508, 1.045)
    locker = [(.392, .74), (.92, .74), (1.226, 1.093), (1.226, 1.339),
              (1.189, 1.376), (.43, 1.376), (.392, 1.338)]
    m.loft(dull, [[(x, y, z) for y, z in locker] for x in (-3.961, -1.688)])
    m.box(s['trim'], -3.901, -1.748, .459, 1.149, 1.356, 1.389)
    for x in (-3.88, -2.818):
        m.box(s['white'], x, x + 1.043, .48, 1.13, 1.375, 1.414, .014, 1)
        m.box(iron, x + .773, x + .975, .749, .875, 1.402, 1.431)
        m.box(steel, x + .803, x + .945, .795, .862, 1.42, 1.457)
        for y in (.571, .967):
            m.box(dull, x - .01, x + .039, y, y + .101, 1.386, 1.427)
    # Horizontal vessel on a pair of slings, with the feed coming through the front bulkhead.
    m.cyl(iron, (-1.733, .766, 1.009), (1.051, .766, 1.009), .08, seg=8)
    profile = [(-1.56, .16), (-1.5, .267), (-1.417, .294), (.53, .294), (.613, .267), (.673, .16)]
    m.loft(steel, [[(x, y, z) for y, z in K.circle_pts(.766, 1.009, r, 12)] for x, r in profile])
    for x in (-1.237, .349):
        m.cyl(iron, (x - .039, .766, 1.009), (x + .039, .766, 1.009), .309, seg=12)
        m.box(iron, x - .055, x + .055, .394, .88, .921, 1.208)
    for y in (.363, .58):
        m.box(steel, -1.703, 1.655, y, y + .086, 1.335, 1.405)
    for x in (-1.574, -.424, .811, 1.53):
        m.box(iron, x - .042, x + .042, .385, .635, .91, 1.366)
    for x in (-1.505, -.457, .636):
        m.box(s['red'], x, x + .407, .378, .433, 1.391, 1.414)
    m.box(s['amber'], 1.423, 1.574, .594, .656, 1.391, 1.418)


def _lines(m, s):
    # A riser and a long valved pipe that turns around the rear head.
    steel, dull, iron = s['steel'], s['brushed'], s['iron']
    m.box(iron, .927, 1.191, .551, .903, .819, 1.326)
    m.cyl(dull, (1.065, .779, 1.25), (1.065, .779, 1.396), .132, seg=10)
    m.box(s['red'], .979, 1.347, .756, .802, 1.373, 1.436)
    m.sweep(steel, [(1.065, .839, 1.289), (1.065, 1.185, 1.289), (1.092, 1.29, 1.289),
                    (1.165, 1.363, 1.289), (1.27, 1.39, 1.289), (1.43, 1.39, 1.289),
                    (4.887, 1.39, 1.289), (5.04, 1.39, 1.289), (5.183, 1.39, 1.25),
                    (5.287, 1.39, 1.146), (5.325, 1.39, 1.004), (5.325, 1.39, .406)],
            K.circle_pts(0, 0, .076, 10), up=(0, 1, 1))
    for x in (1.539, 3.736, 4.73):
        m.box(iron, x - .038, x + .038, 1.348, 1.432, 1.081, 1.279)
        m.cyl(dull, (x - .035, 1.39, 1.289), (x + .035, 1.39, 1.289), .102, seg=10)
    # Flange, cap and handle on the back, beside the ladder.
    m.cyl(dull, (5.082, 1.39, .481), (5.457, 1.39, .481), .134, seg=12)
    m.cyl(iron, (5.393, 1.39, .481), (5.49, 1.39, .481), .165, seg=12)
    m.box(steel, 5.469, 5.537, 1.36, 1.42, .366, .596)
    m.box(dull, 5.268, 5.356, .691, 1.373, .466, .503)


def _rear_kit(m, s):
    # Extinguisher in a two-strap carrier, high enough to clear the cross pipe.
    iron, trim, steel = s['iron'], s['trim'], s['steel']
    m.box(iron, 5.061, 5.195, 1.681, 2.278, -.929, -.754)
    m.box(iron, 5.145, 5.419, 1.658, 1.715, -.955, -.73)
    bottle = [(1.687, .096), (1.766, .114), (1.806, .114), (2.087, .114),
              (2.128, .114), (2.203, .112), (2.249, .087), (2.283, .047)]
    _loft(m, s['red'], [[(x, y, z) for x, z in K.circle_pts(5.296, -.84, r, 10)] for y, r in bottle],
          [(1, iron), (3, iron)])
    m.cyl(trim, (5.296, 2.265, -.84), (5.296, 2.351, -.84), .045, seg=8)
    m.box(trim, 5.27, 5.323, 2.325, 2.358, -.847, -.654)
    hose = [(2.313, -.84), (2.33, -.969), (2.291, -1.027), (2.165, -1.039), (1.887, -.973)]
    m.sweep(trim, [(5.296, y, z) for y, z in hose], K.circle_pts(0, 0, .02, 6), up=(1, 0, 0))
    # Bonding cable spool with a captive take-up crank.
    spool = [(5.161, .092), (5.229, .21), (5.253, .21), (5.27, .171),
             (5.41, .171), (5.427, .21), (5.455, .21), (5.477, .131)]
    _loft(m, iron, [[(x, y, z) for y, z in K.circle_pts(1.231, .018, r, 12)] for x, r in spool],
          [(3, trim), (6, steel)])
    m.box(steel, 5.464, 5.509, 1.217, 1.253, -.113, .052)
    m.cyl(trim, (5.481, 1.235, -.091), (5.581, 1.235, -.091), .019, seg=6)


def build(m, s):
    """Append one body. Axle centres are at X -5.65, 2.45 and 3.90, Y .53 and Z ±1.23."""
    _frame(m, s)
    _tank(m, s)
    _cab(m, s)
    _nose(m, s)
    _deck(m, s)
    _ladder(m, s)
    _tail(m, s)
    _rear_kit(m, s)
    _pump(m, s)
    _delivery(m, s)
    with m.at(K.Matrix.Diagonal((1, 1, -1, 1))):
        _locker(m, s)
        _lines(m, s)
    for side in (-1, 1):
        with m.at(K.Matrix.Diagonal((1, 1, side, 1))):
            _rear_wing(m, s)
            _door(m, s)
            _fittings(m, s)

"""Tobu central air conditioning. Photo index and assumptions in fitdata/tobu/.
The 50000 ventilator, the punched sides of 81505 and the fan cover in the 90000 technical presentation
use separate layouts. Keep the cab and single-arm equipment in the car frame.
"""
import math

import roof_n1000 as RN
import tobu_roof_details as D

AC = 'tmr_ac'
DARK = 'tmr_dark'
METAL = 'tmr_metal'

MATERIALS = [
    (AC, '#c2c5c8', 0.65, 0.38),
    (DARK, '#17181a', 0.0, 0.72),
    (METAL, '#4d5156', 0.6, 0.45),
]


def add_materials(m):
    for name, colour, metallic, roughness in MATERIALS:
        if name not in m.mats:
            m.add(name, colour, metallic=metallic, roughness=roughness)
    RN.add_materials(m)
    return 0


def set_roof_profile(half):
    RN.set_roof_profile(half)


def roof_y(x):
    return RN.roof_profile_y(x)


def _tris(part):
    return sum(len(f.verts) - 2 for f in part.bm.faces)


# Half-width, half-length, crown over rail and fall to the shoulder.
# Only the crown comes from the series specifications (fitdata/tobu).
# The reflected rays from the two photographs of 81505 put the eaves at
# about 3.795 m and the centre near z=0. The longitudinal dimensions
# also use the axle centres on the side views (fitdata/tobu/stations.py).
CASES = {'50000': (.90, 2.63, 4.050, .166),
         '80000': (.865, 2.62, 4.065, .261),
         '90000': (.94, 2.39, 4.1083, .238)}


def _side(mm, style, s, w, length, top, base):
    x = s*w
    for end in (-1, 1):
        if style == '50000':
            # 51003, and the close side view of car 3: tall bank at the end,
            # then three shorter rows and a small rectangular inspection plate.
            for j in range(2):
                for i in range(6):
                    D.slot(mm, DARK, x+s*.003, top-.027-i*.029, end*(length-.058-.085*j), .067, .015)
            for j in range(10):
                for i in range(3):
                    D.slot(mm, DARK, x+s*.003, top-.03-i*.029, end*(1.92-j*.100), .070, .016)
            RN.box(mm, AC, *sorted((x, x+s*.009)), base+.012, base+.116,
                   *sorted((end*.39, end*.60)), skip=('-x' if s > 0 else '+x',))
        elif style == '80000':
            for i in range(4):
                for j in range(21-i%2):
                    z = .79 + (j+.5*(i%2))*.080
                    D.slot(mm, DARK, x+s*.003, top-.029-i*.028, end*z, .050, .017)
            for i in range(6):
                D.slot(mm, DARK, x+s*.003, top-.022-i*.022, end*2.481, .049, .012)
        elif end == 1:
            # The folded side in the Tobu presentation has one punched
            # bank below the louvres. The other half of the lid is closed.
            for i in range(6):
                for j in range(28-i%2):
                    z = .34 + (j+.5*(i%2))*.071
                    D.slot(mm, DARK, x+s*.003, top-.023-i*.0175, z, .048, .011)
        catch = {'50000': .425, '80000': .625, '90000': .115}[style]
        for a in (catch, length-(.215 if style == '50000' else .071)):
            z = end*a
            RN.box(mm, METAL, *sorted((x, x+s*.003)), base, top, z-.004, z+.004)
            for h in (base+.037, top-.022):
                RN.cyl(mm, AC, (x, h, z-.025), (x+s*.008, h, z-.025), .01,
                       seg=6, caps=(False, True))
        # Catch folded down over the bottom flange.
        z = end*(catch+.04)
        RN.box(mm, METAL, *sorted((x, x+s*.016)), base+.012, base+.079, z-.026, z+.026)
        RN.box(mm, AC, *sorted((x+s*.016, x+s*.024)), base+.017, base+.067, z-.02, z+.02)


def _skirt_90000(mm, w, length, base):
    """91003: the lower ledge projects beyond the folded service covers.
    The two views put its outer edge about 1.05 m from the centre, 3.69 m up.
    """
    outer = 1.047
    section = [(-outer, 3.692), (-1.024, 3.703), (-w, base+.003),
               (w, base+.003), (1.024, 3.703), (outer, 3.692)]
    half = length-.006
    for s in (-1, 1):
        z = s*half
        D.strip(mm, AC, [(x, roof_y(x)-.004, z) for x, _ in section],
                [(x, h, z) for x, h in section], (0, 3.65, 0))
        D.strip(mm, AC, [(s*x, h, -half) for x, h in section[3:]],
                [(s*x, h, half) for x, h in section[3:]], (0, 3.44, 0))
        x = s*outer
        RN.box(mm, METAL, *sorted((x-s*.019, x)), roof_y(x)-.007, 3.692, -half, half,
               skip=('-y', '+y', '-z', '+z'))
        RN.box(mm, AC, *sorted((x, x+s*.006)), 3.658, 3.669, -half+.01, half-.01)
        for a in (-2.12, -1.18, 0, 1.18, 2.12):
            RN.cyl(mm, AC, (x, 3.68, a), (x+s*.009, 3.68, a), .008, seg=6, caps=(False, True))


def _end_50000(mm, xs, y, z):
    """51001, photo 45. Nine, eight and seven slots per column. The ends
    follow the curve of the lid. Leave metal between the punched banks.
    """
    ref = (0, 3.7, 0)
    depth = math.copysign(.013, z)

    def fill(xx, lo=None, hi=None):
        bottom = [(x, roof_y(x)+.020 if lo is None else lo, z) for x in xx]
        top = [(x, y(x) if hi is None else hi, z) for x in xx]
        D.strip(mm, AC, bottom, top, ref)

    for side in (-1, 1):
        last = 0.
        for centre, rows in ((.645, 9), (.734, 8), (.823, 7)):
            left, right = centre-.035, centre+.035
            fill([side*u for u in D.subspan(xs, last, left)])
            last = right
            xx = [side*u for u in D.subspan(xs, left, right)]
            prev = None
            for row in range(rows):
                h = roof_y(centre)+.082+row*.028
                fill(xx, prev, h-.0085)
                prev = h+.0085
                outline = ((-.031,-.0085),(.031,-.0085),(.035,-.0045),(.035,.0045),
                           (.031,.0085),(-.031,.0085),(-.035,.0045),(-.035,-.0045))
                rim = [(side*(centre+u), h+v, z) for u, v in outline]
                floor = [(side*(centre+.92*u), h+.71*v, z-depth) for u, v in outline]
                D.recess(mm, METAL, DARK, rim, floor, ref)
                # Fill the four clipped corners so the return never opens into the casing.
                for k, x, dh in ((0, left, -.0085), (2, right, -.0085),
                                 (4, right, .0085), (6, left, .0085)):
                    corner = (side*x, h+dh, z)
                    mm.face([mm.v(p) for p in (rim[k-1], corner, rim[k])], AC, ref=ref)
            fill(xx, prev)
        fill([side*u for u in D.subspan(xs, last, xs[-1])])


def _louvers_50000(mm, y, side, end):
    """The pressings of 51001 open inwards. A shallow fold runs the length
    of each blade. The ends roll down into the sheet beside the opening.
    """
    for i in range(7):
        x = side*(.538+i*.040)
        for bank in range(2):
            a = end*(1.052+bank*.470)
            b = a+end*.434
            xx = [x+side*u for u in (-.018, .002)]
            D.ribbon(mm, METAL, y, xx, a+end*.010, b-end*.010, .003)

            def line(z, scale):
                profile = [(-.009, .016), (-.004, .018), (.008, .013), (.019, .002)]
                return [(x+side*u, y(x+side*u)+lift*scale, z) for u, lift in profile]

            # A dark return just inside the curled lip leaves the shadow visible from above.
            u = x-side*.009
            D.strip(mm, METAL, [(u, y(u)+.003, t) for t in (a, b)],
                    [(u, y(u)+.016, t) for t in (a+end*.018, b-end*.018)], (x, y(x), a))
            ra, rb = line(a+end*.018, 1), line(b-end*.018, 1)
            ref = (x, y(x)-.04, (a+b)/2)
            D.strip(mm, AC, ra, rb, ref)
            D.strip(mm, AC, line(a, .12), ra, ref)
            D.strip(mm, AC, rb, line(b, .12), ref)


def _banks_80000(mm, y, xs, side, length, fans):
    """83504 and 83505: four rows of six short openings on each shoulder,
    with a wide unbroken centre panel. Cut these through the outer sheet.
    The depth of the recess and bevels are estimates.
    """
    rows = [(1.306+i*.257, 1.506+i*.257) for i in range(4)]
    rows = [(-b, -a) for a, b in reversed(rows)] + rows
    cols = [(.464+i*.041, .489+i*.041, rows) for i in range(6)]
    # The central edge lies between the two fan panels in car order.
    stops = sorted([0.] + [z+u for z in fans for u in (xs[6], xs[-7])])
    D.perforated(mm, (AC, METAL, DARK), y, xs[-7:], side, cols, -length, length, lambda z: z, .019, stops)
    for end in (-1, 1):
        # Narrow rows round the fold beside the large punched holes.
        for x in (.808, .840):
            xx = [side*u for u in D.subspan(xs, x-.006, x+.006)]
            for j in range(19):
                a = 1.212+j*.067
                D.ribbon(mm, METAL, y, xx, end*a, end*(a+.043), .003)
    D.longitudinal_joint(mm, AC, y, xs, side*.7385, -length+.034, length-.034)
    for z in (-2.32, -1.84, -1.32, -.67, 0., .67, 1.32, 1.84, 2.32):
        x = side*.766
        RN.cyl(mm, METAL, (x, y(x)-.002, z), (x, y(x)+.009, z), .008, seg=6, caps=(False, True))


def _banks_90000(mm, y, xs, side, length, fan):
    """Slide 27: four transverse groups with eight lengthwise slits each."""
    rows = [(fan-.840+j*.427, fan-.455+j*.427) for j in range(4)]
    cols = []
    for i in range(8):
        x = .647+i*.0385
        cols.append((x-.011, x+.011, rows))
    D.perforated(mm, (AC, METAL, DARK), y, xs[-5:], side, cols, -length, length, lambda z: z, .015,
                 [fan+u for u in xs[4:-4]])
    for left, _, _ in cols:
        x = side*(left-.004)
        for a, b in rows:
            # Roll the lip up on the inboard side of each opening.
            D.strip(mm, AC, [(x, y(x), t) for t in (a, b)],
                    [(x+side*.004, y(x+side*.004)+.006, t) for t in (a, b)], (x, 3.4, fan))


def _bars_90000(mm, y, side):
    # Two short bars bridging the space between the seams. The two
    # visible lengths differ by 14 mm. Assume equal bent handles and
    # mirror the near side. See fitdata/tobu/lid90000.py.
    bends = [(-.087, -.006), (-.087, .018), (-.074, .031),
             (.074, .031), (.087, .018), (.087, -.006)]
    for at in (.55, .83):
        x = side*at
        RN.tube(mm, METAL, [(x, y(x)+h, z) for z, h in bends], .009,
                seg=8, n0=(1, 0, 0), caps=(False, False))


def _central_ac(mm, style):
    w, length, top, drop = CASES[style]
    # 51001 and 83505: two fans separated by a broad hatch. The 90000
    # presentation shows one opening and a solid cover on the other side.
    fans, radius = {'50000': ((-1.48, 1.48), .387),
                    '80000': ((-1.82, 1.82), .410),
                    '90000': ((1.30,), .604)}[style]
    xs, y = D.barrel(w, top-.009, drop)  # allow for the standing seam
    if style == '90000':
        base = 3.716
        _skirt_90000(mm, w, length, base)
    else:
        base = roof_y(w)+.02
        # The plinth and lower edges follow the car's own roof radius.
        D.shell(mm, METAL, lambda x: roof_y(x)+.045, xs[1:-1], -length+.04, length-.04, base-.05)
    for s in (-1, 1):
        x = s*w
        D.strip(mm, AC, [(x, h, -length) for h in (base, y(w))],
                [(x, h, length) for h in (base, y(w))], (0, base, 0))
        RN.box(mm, AC, *sorted((x-s*.028, x+s*.014)), base, base+.021, -length, length)
        _side(mm, style, s, w, length, y(w), base)
        z = s*length
        if style == '50000':
            _end_50000(mm, xs, y, z)
        else:
            D.strip(mm, AC, [(u, base if style == '90000' else roof_y(u)+.02, z) for u in xs],
                    [(u, y(u), z) for u in xs], (0, base, 0))
        bolts = (-.38, 0, .38) if style == '50000' else (-.78, -.38, 0, .38, .78)
        for u in bolts:
            h = base+.033 if style == '90000' else roof_y(u)+.066
            RN.cyl(mm, METAL, (u, h, z), (u, h, z+s*.008), .011, seg=8, caps=(False, True))
        # Flange at the end plate, plus the join of the two service panels.
        seam = {'50000': .990, '80000': 1.10, '90000': .115}[style]
        for at in (length-.185, seam):
            ze = s*at
            D.cover_joint(mm, AC, y, xs, ze)
            for x in (-w+.085, -.42, .42, w-.085):
                RN.cyl(mm, METAL, (x, y(x)-.002, ze+.021), (x, y(x)+.014, ze+.021),
                       .010, seg=8, caps=(False, True))
        # Rolled lower edge on the service cover and its two catches.
        catch = {'50000': 1.035, '80000': 1.16, '90000': .147}[style]
        for at in (-catch, catch):
            x = s*(w-.022)
            xx = D.subspan(xs, *sorted((x-.022, x+.022)))
            D.ribbon(mm, METAL, y, xx, at-.038, at+.038, .003)
            RN.cyl(mm, AC, (x, y(x)+.007, at-.028), (x, y(x)+.007, at+.028), .011, seg=8)
        RN.box(mm, AC, *sorted((s*(w-.005), s*(w+.012))), y(w)-.012, y(w)+.006,
               -length+.013, length-.013)
        if style == '90000':
            _bars_90000(mm, y, s)
        if style == '80000':
            _banks_80000(mm, y, xs, s, length, fans)
        elif style == '90000':
            _banks_90000(mm, y, xs, s, length, fans[0])
        else:
            # Match the two well perimeters at the inner edge.
            D.perforated(mm, (AC, METAL, DARK), y, xs[-5:], s, [], -length, length, lambda z: z, 0,
                         [z+u for z in fans for u in xs[4:-4]])
    middle = xs[6:-6] if style == '80000' else xs[4:-4]
    span = middle[-1]
    start = -length
    for z in fans:
        if style == '80000':
            a, b = (-length, 0.) if z < 0 else (0., length)
            D.punched_panel(mm, AC, y, middle, z, radius, a, None, b, style)
        else:
            D.ribbon(mm, AC, y, middle, start, z-span, 0)
        D.fan(mm, (AC, METAL, DARK), y, xs, z, radius, style)
        start = z+span
        if style == '50000':
            for side in (-1, 1):
                _louvers_50000(mm, y, side, math.copysign(1, z))
    if style != '80000':
        D.ribbon(mm, AC, y, middle, start, length, 0)


def _ventilator(mm, z):
    """Twin-bank ventilator on the early 50050 cars, as on 51001."""
    xs, y = D.barrel(.61, 3.991, .045)
    base = roof_y(.61)-.01
    D.shell(mm, AC, y, xs, z-.415, z+.415, base)
    for end in (-1, 1):
        a = z+end*.425
        for x in (-.46, -.23, 0, .23, .46):
            RN.cyl(mm, METAL, (x, base+.048, a-end*.012), (x, base+.048, a),
                   .012, seg=8, caps=(False, True))
        for x in (-.27, 0, .27):
            RN.box(mm, METAL, x-.013, x+.013, 3.914, 3.952, *sorted((a-end*.015, a+end*.028)))
        RN.cyl(mm, AC, (-.27, 3.938, a+end*.024), (.27, 3.938, a+end*.024), .009, seg=8)
    for side in (-1, 1):
        x = side*.61
        for dz in (-.186, .186):
            for i in range(6):
                h = y(.61)-.045-(5-i)*.044
                D.slot(mm, DARK, x+side*.003, h, z+dz, .32, .021)
                RN.box(mm, AC, *sorted((x, x+side*.023)), h+.006, h+.014, z+dz-.16, z+dz+.16)


def _end_cover(mm):
    """Low cover and mounting flange on 51001, viewed from the gangway."""
    foot = roof_y(.48)+.015
    z0, z1 = -9.20, -7.73
    profile = [(-.44, foot), (-.338, 3.775), (-.316, 3.784), (0, 3.797),
               (.316, 3.784), (.338, 3.775), (.44, foot)]
    lines = [[(x, h, z) for x, h in profile] for z in (z0, z1)]
    D.strip(mm, AC, *lines, (0, 3.68, -8.46))
    for line in lines:
        mm.face([mm.v(p) for p in line], AC, ref=(0, 3.68, -8.46))
    RN.box(mm, METAL, -.42, .42, foot-.043, foot, z0+.024, z1-.024)
    RN.box(mm, AC, -.51, .51, foot-.009, foot+.005, z0, z1)
    for s in (-1, 1):
        for z in (-9.09, -8.46, -7.84):
            RN.cyl(mm, METAL, (s*.47, foot, z), (s*.47, foot+.030, z),
                   .023, seg=6, caps=(False, True))


def _aerial_80000(mm, h, z):
    """Rounded stem and a swept cap, seen from both sides of 81505.
    The two silhouettes constrain the width of the stem much better than
    the plan of the tip. Estimated taper and roll at the edges.
    """
    prior = None
    for y, w, r, length in [
        (.018, .052, .050, 0), (.214, .047, .044, 0), (.230, .047, .044, .059),
        (.243, .047, .044, .243), (.250, .047, .044, .260),
        (.282, .047, .044, .260), (.295, .036, .031, .247),
    ]:
        # Clockwise in the x,z plane from the front. Carry the forward
        # semicircle up from the shaft and stretch only the rear half.
        outline = [(w*math.sin(i*math.pi/6), r*math.cos(i*math.pi/6)) for i in range(12)]
        if length:
            b = w * (.90 if length < .1 else .53)
            outline[4:9] = [(b, .019-length), (b*.72, .005-length), (0, -length),
                            (-b*.72, .005-length), (-b, .019-length)]
        row = [mm.v((x, h+y, z+u)) for x, u in outline]
        if prior:
            for i in range(len(row)):
                mm.face([prior[i-1], prior[i], row[i], row[i-1]], METAL, smooth=True)
        prior = row
    mm.face(prior, METAL)


def _radio_post(mm, z, raised=False):
    """Centreline posts on 81505 and 91003, see panel.py and aerials.py.
    The 90000 has the black gasket and raised plinth visible on 90001.
    The mounting plates of 81505 are below the sight line in both views.
    """
    h = roof_y(0)
    if raised:
        RN.box(mm, AC, -.094, .094, h-.009, h+.061, z-.105, z+.105, skip=('-y',))
        RN.box(mm, DARK, -.098, .098, h+.061, h+.074, z-.109, z+.109, skip=('-y',))
        h += .07
    RN.box(mm, METAL, -.092, .092, h-.01, h+.024, z-.098, z+.098, skip=('-y',))
    for s in (-1, 1):
        for d in (-.069, .069):
            RN.cyl(mm, AC, (s*.068, h+.024, z+d), (s*.068, h+.034, z+d), .010, seg=6, caps=(False, True))
    if not raised:
        _aerial_80000(mm, h, z)
        return
    # Taper and bevel of the 90000 cap are visible in the head-on view.
    section = [(.064, .018), (.055, .277), (.041, .295), (-.274, .295),
               (-.295, .286), (-.295, .244), (-.073, .233), (-.057, .219), (-.063, .018)]
    lines = [[(x, h+y, z+d) for d, y in section] for x in (-.048, .048)]
    for line in lines:
        mm.face([mm.v(p) for p in line], METAL, ref=(0, h+.15, z))
    for i in range(len(section)-1):
        ref = (0, h+.267, z-.151) if 2 <= i <= 5 else (0, h+.15, z)
        D.strip(mm, METAL, lines[0][i:i+2], lines[1][i:i+2], ref)


def _white_cap(mm, x, z):
    """Near-white housings outboard of the posts, 91003. Six bolts estimated."""
    h = roof_y(x)
    RN.lathe(mm, AC, (x, h-.008, z), (0, 1, 0),
             [(.095, 0), (.095, .031), (.062, .031), (.057, .299),
              (.054, .311), (.047, .317), (.023, .321), (0, .322)], seg=20, cap0=False)
    for i in range(6):
        a = i*math.pi/3
        u, v = x+.078*math.sin(a), z+.078*math.cos(a)
        RN.cyl(mm, METAL, (u, h+.023, v), (u, h+.038, v), .009, seg=6, caps=(False, True))
    RN.cyl(mm, DARK, (x, h+.069, z+.057), (x, h+.069, z+.064), .008, seg=8, caps=(False, True))


def _end_flashing_80000(mm, kind):
    """83505 has a silver return over both blue shoulders. Its arch
    is shallower than the sheet beneath it. See shoulder.py, 106975.
    End the flange within the existing drip lip, above the side bands.
    """
    skin = 't8_roof'
    half = [(x, 3.642-.060*(x/1.215)**2) for x, _ in RN._PROFILE if x < 1.20]
    half.extend([(1.215, 3.582), (1.313, 3.511), (1.355, 3.485), (1.377, 3.459),
                 (1.389, 3.420), (1.393, 3.360)])
    top = [(-x, h) for x, h in half[:0:-1]] + half
    bottom = [(x*.985, 3.350) for x, _ in top]
    for end in ((-1,) if kind == 'cab' else (-1, 1)):
        ref = (0, 3.355, end*9.695)
        sections = []
        for z in (end*9.686, end*9.705):
            upper = [(x, h, z) for x, h in top]
            lower = [(x, h, z) for x, h in bottom]
            D.strip(mm, skin, lower, upper, ref)
            sections.append((lower, upper))
        (lo, hi), (back, edge) = sections
        D.strip(mm, skin, hi, edge, ref)
        D.strip(mm, skin, lo, back, ref)
        for i in (0, -1):
            D.strip(mm, skin, [lo[i], hi[i]], [back[i], edge[i]], ref)


def roof(part, kind, style='50000', number=None):
    n0 = _tris(part)
    mm = RN._Mesh(part)
    join = {'50000': 9.36, '80000': 9.20, '90000': 9.16}[style]
    if style == '80000':
        # Its painted cantrail already includes the folded rain lip. There
        # is no additional silver extrusion over the blue in either view.
        front = join if kind == 'cab' else 9.683
        D.joints(mm, 't8_roof', METAL, -9.683, front, half_width=1.215)
        _end_flashing_80000(mm, kind)
        for s in (-1, 1):
            # 83505: a bright strip between the AC and the blue shoulder.
            span = [s*u for u in (.900, .916, .982, .995)]
            line = [(x, roof_y(x)+h) for x, h in zip(span, (-.002, .009, .009, -.002))]
            # The interior point for winding must follow the lowered skin.
            D.strip(mm, AC, [(x, h, -9.614) for x, h in line],
                    [(x, h, front-.059) for x, h in line], (s*.947, roof_y(.947)-.005, 0))
    else:
        D.edges(mm, kind, 't'+style[0]+'_roof', AC, METAL, DARK, join, .010)
    first = len(mm.bm.verts)
    _central_ac(mm, style)
    # Seen from both sides, the four vent fields on 91003, 92003 and
    # 90003 are aft of the centre of the casing. Turn the *whole* unit
    # around its vertical axis, then place it. Local +z is Blender -Y.
    if style == '90000' or (style == '50000' and kind == 'cab'):
        mm.bm.verts.ensure_lookup_table()
        station = -.98 if style == '90000' else (-.125 if number in ('50092', '51092') else -.24)
        for i in range(first, len(mm.bm.verts)):
            co = mm.bm.verts[i].co
            if style == '90000':
                co.x, co.y = -co.x, -co.y
            co.y -= station
    if style == '50000':
        D.end_flashing(mm, 't5_roof', kind, .083)
        D.shoulder(mm, kind, 't5_roof', AC, METAL, 1.21, join, full_brow=True)
        # The 51007 and 51092 sets have no roof ventilator. Only the
        # 51xxx cab carries the low end cover, even when it trails (TJ).
        if number in ('51051', '52051', '50051'):
            _ventilator(mm, -4.73 if kind == 'cab' else -4.48)
        if number in ('51007', '51051', '51092'):
            _end_cover(mm)

    if kind == 'cab':
        if style == '90000':
            for z in (6.92, 3.62):
                _radio_post(mm, z, raised=True)
            if number == '91003':
                for x in (-.73, .73):
                    _white_cap(mm, x, 5.27)
        elif style == '80000':
            for z in (7.38, 5.37):
                _radio_post(mm, z)
        else:
            D.radio(mm, AC, METAL, 9.06)
    else:
        # Middle M car: single-arm pantograph at rear end (-7.60, knee -1) + HV gear
        save = RN.P_SHAFT_Y, RN.P_LOWERED
        # Lengthen the bearing blocks to the original pivot. Keep the moving
        # pantograph, its link angles and the 5 m contact strips in place.
        RN.P_SHAFT_Y = 3.895
        RN.P_LOWERED = 4.080
        try:
            RN.pantograph(part, -7.60, height=5.0, knee=-1)
            RN.pantograph_gear(part, -7.60, knee=-1, side=-1, z_end=-9.75, z_mid=0.0)
        finally:
            RN.P_SHAFT_Y, RN.P_LOWERED = save
    return _tris(part) - n0

"""Folded skirts, lower apron and electric connections of the JR cabs.
Top and bottom corners are picked in fitdata/jr-face/clicks.py. The
returns, gauge of the plate and brackets behind the beams are estimated.
"""
import math

from jr_cab import sheet, seq, POCKET_TAPER

# Top edges, outwards from the V. Different openings at the head of a
# suburban set, a Boso car with an electric coupler and a Nambu end.
CUTS = {
    'joban': ((.342, .326), (.693, .675)),
    'low': ((.541, .513), (.694, .675)),
    'tozai': ((.559, .559), (.650, .697)),
    'kinkou': ((.351, .312), (.694, .661)),
    'boso': ((.394, .318), (.703, .596), (.816, .596), (.820, .759)),
    'nambu': ((.892, .399),),
}


def fold(x):
    return 9.949-.125*abs(x)


def outline(kind, side):
    """(x, z, bottom, top) in m, looking along the bend from the nose."""
    cuts = CUTS[kind]
    edge = cuts[-1][1]
    bottom = .204 if kind == 'nambu' else .172
    yield 0., fold(0.), bottom, cuts[0][1]
    for x, top in cuts:
        yield side*x, fold(x), bottom, top
    if kind == 'nambu':
        # Older open anti-climber, dark and much lower in section.
        # j24: junction with the outer pair of stays at -973 and +805
        # on a plane 9.80 m forward, estimated 892 mm from centre.
        for x, z, y0, y1 in ((1.054, 9.798, .214, .399), (1.124, 9.764, .246, .399),
                             (1.232, 9.695, .285, .399), (1.256, 9.656, .294, .399),
                             (1.271, 9.588, .302, .399), (1.271, 9.343, .328, .424)):
            yield side*x, z, y0, y1
        return
    start = 1.059 if kind != 'tozai' else 1.076
    if kind == 'tozai' and side > 0:
        # Clearance for the outlet and hose to the right of the head.
        for x, y in ((.985, edge), (.989, .630), (start, .630), (1.112, .630), (1.116, edge)):
            yield x, fold(x), bottom+max(0., x-start), y
    else:
        yield side*start, fold(start), bottom, edge
    # A flat chamfer across the lower corner. Only the narrow turn into
    # the return is rolled, to keep a readable change of plane at the V.
    w = 1.276 if kind == 'tozai' else 1.304
    radius = .081
    cx = w-radius
    cz = fold(cx)-radius
    for a in seq(math.atan(.125), math.pi/2, 6):
        x = cx+math.sin(a)*radius
        z = cz+math.cos(a)*radius
        y0 = bottom+(x-start)*.897
        yield side*x, z, y0, edge
    yield side*w, 9.485, y0+.012, edge
    yield side*w, 9.342, y0+.069, edge-.032


def skirt(part, kind, mat):
    profile = list(reversed(list(outline(kind, -1))))[:-1]+list(outline(kind, 1))
    t = .011 if kind == 'nambu' else .009
    # Build the section on its bisector, including the rear and the two
    # cut edges. Thinning at a corner would be noticeable from below.
    normals = []
    for a, b in zip(profile, profile[1:]):
        x, z = a[1]-b[1], b[0]-a[0]
        length = math.hypot(x, z)
        normals.append((x/length, z/length))
    rows = []
    for i, (x, z, bot, top) in enumerate(profile):
        ax, az = normals[max(0, i-1)]
        bx, bz = normals[min(i, len(normals)-1)]
        f = 1/(1+ax*bx+az*bz)
        nx, nz = (ax+bx)*f, (az+bz)*f
        rows.append([(x-nx*d, h, z-nz*d) for d, h in (
            (.0017, bot), (0., bot+.0017), (0., top-.0017), (.0017, top),
            (t-.0017, top), (t, top-.0017), (t, bot+.0017), (t-.0017, bot))])
    for a, b, (nx, nz) in zip(rows, rows[1:], normals):
        for j, (factor, up) in enumerate(((0, -1), (1, -1), (1, 0), (1, 1),
                                          (0, 1), (-1, 1), (-1, 0), (-1, -1))):
            # Preserve sharp folds where the plate was creased.
            smooth = abs(nx) > .16 and j in (2, 6)
            sheet(part, [a[j-1], b[j-1], b[j], a[j]], mat, (factor*nx, up, factor*nz), smooth=smooth)
    for row in (rows[0], rows[-1]):
        sheet(part, row, mat, (0, 0, -1), smooth=False)


def lower_lip(cab):
    """Narrow moulding at the bottom of the cab, folded into the steps.
    The opening itself goes back to the pocket on either side of the head."""
    if cab.shape == 'kinkou':
        return
    y = 1.131 if cab.shape == 'tozai' else 1.107
    width = 1.322 if cab.shape == 'tozai' else 1.269
    x0 = .326
    part = cab.part
    # Use the cab finish taken from a clear piece of the same moulding,
    # between the front mask and the lower nose.
    a, b, c, d = cab.bd.Body.FACE_UV
    u, v = (1.-a)/(b-a), ((1.160 if cab.shape != 'tozai' else 1.189)-c)/(d-c)
    mat = cab.p+'face'
    for sign in (-1, 1):
        old = None
        for x in seq(0., width, 24):
            f = min(1., 4*(1-x/width))
            row = [cab.point(sign*x, y+dy, depth*f+.001) for dy, depth in (
                (.083, -.012), (.056, .013), (.041, .045), (.030, .047),
                (.001, .042), (-.004, .006), (-.008, -.006))]
            if old:
                for j in range(1, len(row)):
                    normal = (0, .7 if j < 4 else -1 if j > 4 else 0, 1)
                    sheet(part, [old[j-1], row[j-1], row[j], old[j]], mat, normal,
                          lambda *args: (u, v), smooth=j <= 3)
            old = row
        sheet(part, old, mat, (sign, 0, 0), lambda *args: (u, v), smooth=False)
        if cab.shape == '209':
            # Revolved moulding returns into the flared coupler pocket.
            # The small front flange on both sides takes the same paint.
            old = None
            for h in (cab.bd.BOTTOM, y):
                x = sign*(x0+POCKET_TAPER*(y-h))
                row = [(x, h, 9.462), cab.point(x, h, .002), cab.point(x+sign*.012, h, .002)]
                if old:
                    sheet(part, [old[0], old[1], row[1], row[0]], cab.p+'under', (-sign, -.3, 0), smooth=False)
                    sheet(part, [old[1], old[2], row[2], row[1]], mat, (0, 0, 1),
                          lambda *args: (u, v), smooth=False)
                old = row
        else:
            cab.box('under', *sorted((sign*(x0-.004), sign*(x0+.016))), .995, y, 9.480, 9.797)
    cab.box('under', -x0, x0, y-.005, y+.009, 9.471, 9.796)
    cab.box('under', -x0, x0, .976, y, 9.46, 9.48)
    cab.panel('black', (-.082, .082, y+.008, y+.030), .052)


def electrical(gear, zf):
    """Fine details on the crosswise barrel of the connector door. Also
    used on the coupled end of a Jōban set and both ends of the Boso car.
    The barrel itself comes from the E231-1000 assembly."""
    gr, dg = 'ec_grey', 'ec_dark'
    z = zf-.182
    for sign in (-1, 1):
        x = .222*sign
        gear.box(dg, x-.027, x+.027, .458, .663, z+.012, z+.020, bevel=.003, segments=1)
        for y in (.48, .645):
            gear.cylinder(gr, (x, y, z+.026), .012, .016, axis='z', segments=8)
            gear.cylinder('ec_silver', (x, y, z+.035), .006, .007, axis='z', segments=6)
        gear.box(gr, x-.022, x+.023, .414, .476, z-.136, z-.031, bevel=.006, segments=1)
        gear.cylinder(dg, (x, .448, z-.028), .009, .011, axis='z', segments=8)
        gear.cylinder(gr, (x, .681, z-.043), .019, .060, axis='x', segments=10)
        gear.cylinder('ec_silver', (x, .684, z-.057), .009, .058, axis='y', segments=8)
        gear.beam(dg, (.122*sign, .651, z-.177), (.153*sign, .789, z-.285), .036, .059)
        gear.beam(dg, (.239*sign, .423, z-.136), (.451*sign, .717, z-.332), .047, .052)
        gear.cylinder(gr, (.236*sign, .435, z-.152), .020, .076, axis='x', segments=10)
        for dx in (.085, .116):
            gear.cylinder('ec_rubber', (sign*dx, .486, z-.303), .014, .324, axis='z', segments=10)
            gear.cylinder(gr, (sign*dx, .486, z-.201), .019, .022, axis='z', segments=10)
    gear.beam(dg, (-.025, .56, z+.158), (-.143, .589, z+.166), .019, .014)
    gear.cylinder(gr, (-.025, .56, z+.160), .014, .011, axis='z', segments=10)
    gear.cylinder('ec_rubber', (.109, .429, z-.212), .034, .214, axis='z', segments=10)
    gear.cylinder(gr, (.109, .429, z-.196), .037, .023, axis='z', segments=10)


def sockets(gear, kind):
    """Jumpers and coupler air fittings hanging under the moulded ledge."""
    gr, dg = 'ec_grey', 'ec_dark'
    for sign in (-1, 1):
        x = 1.012*sign
        if kind == 'nambu':
            x = .892*sign
            gear.box(dg, x-.031, x+.031, .316, .756, 9.608, 9.688, bevel=.004, segments=1)
            gear.box(gr, x-.054, x+.054, .311, .345, 9.598, 9.843)
            gear.beam(gr, (x, .365, 9.810), (x-.037*sign, .778, 9.722), .035, .042)
            gear.beam(gr, (sign*.353, .358, 9.811), (sign*.345, .611, 9.646), .026, .041)
            continue
        if kind in ('boso', 'kinkou', 'joban') and sign < 0:
            x = -.979
            gear.box(gr, x-.087, x+.087, .755, .987, 9.374, 9.697, bevel=.013, segments=1)
            for r, z, mat in ((.080, 9.701, gr), (.070, 9.716, dg), (.060, 9.729, gr)):
                gear.cylinder(mat, (x, .855, z), r, .022, axis='z', segments=18)
            gear.box(dg, x-.009, x+.009, .838, .966, 9.730, 9.747)
            gear.cylinder('ec_silver', (x, .769, 9.728), .006, .122, axis='x', segments=8)
        if kind == 'tozai' and sign > 0:
            x = .910
            gear.box(dg, x-.087, x+.086, .711, .972, 9.485, 9.673, bevel=.009, segments=1)
            gear.box('ek_sidelamp', x-.049, x+.044, .754, .866, 9.655, 9.682, bevel=.008, segments=1)
            gear.cylinder(gr, (x, .870, 9.686), .009, .130, axis='x', segments=8)
            gear.box(gr, 1.318, 1.350, .576, .918, 9.401, 9.617)
            gear.box(gr, 1.138, 1.329, .689, .731, 9.485, 9.585)
            gear.box(dg, 1.037, 1.111, .651, .902, 9.672, 9.720)
        x = .736*sign
        for dx in (-.021, .021):
            gear.cylinder(dg, (x+dx, .861, 9.545), .016, .263, axis='y', segments=10)
            gear.cylinder(gr, (x+dx, .927, 9.545), .021, .027, axis='y', segments=10)
        gear.cylinder(gr, (x, .731, 9.545), .021, .080, axis='x', segments=10)

"""Pressed roof panels in the train frame. All secondary dimensions in metres are estimates.
See fitdata/tobu/ref/list.json. Keep the continuous skin of these cars, especially the A-train
aluminium shoulders. Their body models already include the drip lip at 3.34 m.
"""
import math

import roof_n1000 as RN
from roof_sheet import join_rows


def strip(mm, mat, lo, hi, ref):
    """Two lines of a folded sheet. Keep edges sharp and orient each panel independently."""
    a = [mm.v(p) for p in lo]
    b = [mm.v(p) for p in hi]
    for i in range(1, len(a)):
        mm.face([a[i-1], a[i], b[i], b[i-1]], mat, ref=ref)


def shell(mm, mat, y, xs, z0, z1, bottom):
    """Barrel between two upright end plates. No lower fan of triangles across the roof."""
    lines = [[(x, y(x), z) for x in xs] for z in (z0, z1)]
    ref = (0, bottom, (z0+z1)/2)
    strip(mm, mat, *lines, ref)
    for x in (xs[0], xs[-1]):
        strip(mm, mat, [(x, bottom, z0), (x, bottom, z1)],
              [(x, y(x), z0), (x, y(x), z1)], ref)
    for line in lines:
        strip(mm, mat, line, [(x, bottom, z) for x, _, z in line], ref)


def ribbon(mm, mat, y, xs, z0, z1, lift):
    """Skin following the crown. Pass the same stations as the parent panel."""
    strip(mm, mat, [(x, y(x)+lift, z0) for x in xs],
          [(x, y(x)+lift, z1) for x in xs], (0, 0, z0))


def _fold_row(mm, line, shade):
    layers = mm.bm.verts.layers.float
    occlusion = layers.get('crease_ao') or layers.new('crease_ao')
    row = [mm.v(p) for p in line]
    for v in row:
        v[occlusion] = shade
    return row


def cover_joint(mm, ac, y, xs, z, style):
    """Rolled lip and a narrow shadow in the fold. A flat black line
    alternates between the full contrast and none as the camera moves.
    These estimates keep the cabinet height and the original screw line.
    """
    # Roll back into the cover. A vertical 4 mm edge catches one pixel
    # every few columns below the crease in the chase view. Fade the
    # shadow over the roll as well, starting where it meets the sheet.
    if style == '30000':
        # On 31607, 27 mm at half contrast (punches.py). The fasteners
        # stand another 2 mm above this return, reaching the stated top.
        half = [(.004, .004, .80), (.014, .004, .38), (.024, .0035, .27), (.042, -.002, 0)]
        profile = [(-p, h, a) for p, h, a in reversed(half)] + half
    else:
        # The 90000 is installed the other way round.
        # Keep some shadow over the crest, where the valley disappears
        # edge-on. The shading between these points is an estimate.
        a, b = (.40, .28) if style == '90000' else (.08, 0)
        profile = [(-.035, -.002, 0), (-.023, .004, .25), (-.006, .004, .78),
                   (.003, .004, .84), (.017, .009, a), (.026, .009, b),
                   (.044, -.002, 0)]
    rows = [_fold_row(mm, [(x, y(x)+lift, z+dz) for x in xs], shade)
            for dz, lift, shade in profile]
    for a, b in zip(rows, rows[1:]):
        for j in range(1, len(xs)):
            mm.face([a[j-1], a[j], b[j], b[j-1]], ac, smooth=True, ref=(0, 3.5, z))
    for end in (0, -1):
        mm.face([row[end] for row in rows], ac, ref=(0, 3.5, z))


def longitudinal_joint(mm, ac, y, xs, x, za, zb, span=.017):
    """Rolled edge of the cover alongside the openings. Interpolate
    the shadow across the clear land and follow the barrel's chords.
    """
    stops = sorted({*subspan(xs, x-span, x+span), x-.002, x+.002})
    rows = []
    for u in stops:
        shade = .79*min(1., max(0., (span-abs(u-x))/(span-.002)))
        rows.append(_fold_row(mm, [(u, y(u)+.002, t) for t in (za, zb)], shade))
    # Put both edge returns slightly inside the lid. The transverse lip
    # above this joint has another 2 mm of clearance at crossings.
    rows.insert(0, [mm.v((stops[0], y(stops[0])-.002, t)) for t in (za, zb)])
    rows.append([mm.v((stops[-1], y(stops[-1])-.002, t)) for t in (za, zb)])
    ref = (x, y(x)-.05, (za+zb)/2)
    for a, b in zip(rows, rows[1:]):
        mm.face([a[0], a[1], b[1], b[0]], ac, ref=ref)
    for end in (0, 1):
        mm.face([row[end] for row in rows], ac, ref=ref)


def louvre_50000(mm, ac, y, centre, side, a, b):
    """Cross-section of one inward-facing pressed louvre, 51001 image 45.
    Carry the shaded return into the same sheet. Roll both ends down
    into the deck, rather than leaving separate strips above it.
    """
    section = [(-.019, -.002, 0), (-.016, .003, .68), (-.010, .003, .85),
               (-.008, .010, .60), (-.004, .012, .06), (.008, .009, 0),
               (.019, -.002, 0)]
    along = math.copysign(.018, b-a)
    rows = []
    for offset, h, shade in section:
        x = centre+side*offset
        rows.append(_fold_row(mm, [(x, y(x)+lift, z) for lift, z in
            [(-.002, a), (h, a+along), (h, b-along), (-.002, b)]], shade))
    for i, (r, s) in enumerate(zip(rows, rows[1:])):
        for j in range(3):
            # The ends of the press roll outwards. Keep the inner
            # fold sharp where the edge turns down into the slot.
            z = a if j == 0 else (b if j == 2 else (a+b)/2)
            mm.face([r[j], r[j+1], s[j+1], s[j]], ac, smooth=i >= 3,
                    ref=(centre, y(centre)-.080, z))


def slot(mm, mat, x, y, z, w, h):
    """A short punched slot on a vertical side. w along the car, h up."""
    r = min(h*.35, w*.20)
    corners = [(-w/2+r, -h/2), (w/2-r, -h/2), (w/2, -h/2+r), (w/2, h/2-r),
               (w/2-r, h/2), (-w/2+r, h/2), (-w/2, h/2-r), (-w/2, -h/2+r)]
    mm.face([mm.v((x, y+dy, z+dz)) for dz, dy in corners], mat, ref=(0, y, z))


def edges(mm, kind, skin, ac, metal, dark, cab_join, lip):
    """Open rain channel just above the existing drip lip, end flashing and cab joint.
    Stop at the start of the car-end radius. Bellows on a Tobu only surround the doorway.
    """
    z0, z1 = -9.683, cab_join if kind == 'cab' else 9.683
    for side in (-1, 1):
        x = (1.385 + lip) * side
        # Two folded edges and the floor of the channel, open towards the sky.
        profile = [(1.382, 3.365), (1.385+lip, 3.365), (1.385+lip, 3.394),
                   (1.381+lip, 3.394), (1.381+lip, 3.371), (1.381, 3.371)]
        for i, (a, b) in enumerate(zip(profile, profile[1:])):
            ref = (x - side*.002, 3.369 if i else 3.38, 0)
            strip(mm, (skin, skin, ac, metal, dark)[i],
                  [(side*u, v, z0) for u, v in (a, b)],
                  [(side*u, v, z1) for u, v in (a, b)], ref)
        # Cap the folded return at the two ends.
        for z in (z0, z1):
            mm.face([mm.v((side*u, v, z)) for u, v in profile], skin, ref=(x, 3.36, 0))
    joints(mm, skin, metal, z0, z1)


def joints(mm, skin, metal, z0, z1, half_width=1.4):
    # Use the actual body vertices across the shoulder. A chord between widely
    # spaced samples would disappear into the round sheet.
    xs = sorted({s*x for x, y in RN._PROFILE if y > 3.379 and x <= half_width for s in (-1, 1)})
    y = RN.roof_profile_y
    for z, sign in ((z0, 1), (z1, -1)):
        ribbon(mm, metal, y, xs, z, z+sign*.014, .003)
        ribbon(mm, skin, y, xs, z+sign*.014, z+sign*.048, .006)
        ribbon(mm, metal, y, xs, z+sign*.048, z+sign*.054, .003)
        strip(mm, skin, [(x, y(x)+.002, z+sign*.014) for x in xs],
              [(x, y(x)+.006, z+sign*.014) for x in xs], (0, 3.4, 0))


def barrel(width, top, drop):
    """Return stations and the exact piecewise linear surface used by the grilles."""
    xs = [width*i/12 for i in range(-12, 13)]

    def height(i):
        return top - drop*(i/12)**2

    def y(x):
        q = min(abs(x)*12/width, 12)
        i = math.floor(q)
        return height(i) + (height(i+1)-height(i))*(q-i)
    return xs, y


def subspan(xs, a, b):
    return [a] + [x for x in xs if a+1e-6 < x < b-1e-6] + [b]


def recess(mm, edge, dark, rim, bottom, back):
    """Taper a cut into the panel. The return faces the centre of the opening."""
    centre = tuple(sum(axis)/(2*len(rim)) for axis in zip(*rim, *bottom))
    mm.face([mm.v(p) for p in bottom], dark, ref=back)
    for i in range(len(rim)):
        quad = (rim[i-1], rim[i], bottom[i], bottom[i-1])
        # A point in the surrounding metal, mirrored across this wall.
        ref = tuple(sum(axis)/2-mid for axis, mid in zip(zip(*quad), centre))
        mm.face([mm.v(p) for p in quad], edge, ref=ref)


def perforated(mm, mats, y, xs, side, columns, low, high, z, depth, adjacent=()):
    """Skin and through-cuts over one shoulder. Each column may have a different
    sequence of openings. z maps increasing panel distances to the car frame.
    """
    cover, edge, dark = mats

    def sheet(a, b, start, end):
        xx = [side*x for x in subspan(xs, a, b)]
        ribbon(mm, cover, y, xx, z(start), z(end), 0)

    # Keep each intervening strip continuous with every mouth on either
    # side. A single long quad here left black pinholes halfway across
    # 81505's lid in the game, in line with the columns of holes.
    # join_rows advances only towards increasing stations. A point out
    # of order folds the strip back onto itself along the centre panel.
    assert all(a < b for a, b in zip([low, *adjacent], [*adjacent, high]))
    breaks = {xs[0]: adjacent}
    for left, right, rows in columns:
        breaks[left] = breaks[right] = [u for row in rows for u in row]

    def between(a, b):
        # Omit redundant section points closer than the delivery grid.
        # At x=0.505 m on 81505 a 0.42 mm sliver otherwise collapses.
        stations = [a]+[x for x in xs if a+.002 < x < b-.002]+[b]
        previous = None
        for x in stations:
            u = side*x
            row = [(t, mm.v((u, y(u), z(t)))) for t in [low, *breaks.get(x, ()), high]]
            if previous:
                join_rows(mm, cover, previous, row, (0, 0, z(low)))
            previous = row

    prev = xs[0]
    for left, right, rows in columns:
        assert prev < left < right < xs[-1]
        between(prev, left)
        prev = right
        last = low
        for start, end in rows:
            assert last < start < end < high
            sheet(left, right, last, start)
            last = end
            x0, x1 = side*left, side*right
            z0, z1 = z(start), z(end)
            dx = side*min(.004, (right-left)/6)
            dz = math.copysign(.005, z1-z0)
            corners = ((x0, z0), (x1, z0), (x1, z1), (x0, z1))
            rim = [(x, y(x), t) for x, t in corners]
            inside = ((x0+dx, z0+dz), (x1-dx, z0+dz), (x1-dx, z1-dz), (x0+dx, z1-dz))
            bottom = [(x, y(x)-depth, t) for x, t in inside]
            recess(mm, edge, dark, rim, bottom, (0, 2, 0))
        sheet(left, right, last, high)
    between(prev, xs[-1])


def shoulder(mm, kind, skin, ac, metal, x, join, *, full_brow):
    """Raised lip inset from the eave. 31607 has short curved corners.
    The bright extrusion on 51001 turns right across the cab. Neither is
    the narrow drip edge above the passenger doors. Section heights estimated.
    """
    y = RN.roof_profile_y
    back = -9.68
    front = join-.063 if kind == 'cab' else 9.68
    radius = .23
    for side in (-1, 1):
        if full_brow:
            # Stepped border of the central sheet and the flat beside it.
            # A narrow seam runs against the outer lip.
            strip(mm, skin, [(side*.955, y(.955)+.013, z) for z in (back, front)],
                  [(side*1.018, y(1.018)+.002, z) for z in (back, front)], (0, 0, 0))
            strip(mm, skin, [(side*.955, y(.955), z) for z in (back, front)],
                  [(side*.955, y(.955)+.013, z) for z in (back, front)], (side, 3.4, 0))
        end = front-radius if kind == 'cab' else front
        ribbon(mm, metal, y, [side*(x-.032), side*(x-.012)], back, end, .003)
        # Sweep a folded section around the forward corner, maintaining
        # the local height of the skin on the receding side of the arc.
        path = [(x, back, 1, 0), (x, end, 1, 0)]
        if kind == 'cab':
            for i in range(1, 9):
                a = i*math.pi/16
                u, v = math.cos(a), math.sin(a)
                path.append((x-radius+radius*u, end+radius*v, u, v))
            if full_brow:
                path.extend((a, front, 0, 1) for a, h in reversed(RN._PROFILE) if a < x-radius)
        sections = []
        for u, z, dx, dz in path:
            sections.append([(side*(u+d*dx), y(u+d*dx)+h, z+d*dz)
                             for d, h in ((-.014, -.002), (-.010, .031), (.010, .031), (.023, -.002))])
        for a, b in zip(sections, sections[1:]):
            ref = tuple((a[0][j]+a[-1][j]+b[0][j]+b[-1][j])*.25 for j in range(3))
            strip(mm, ac, a, b, ref)
        if kind == 'cab' and not full_brow:
            mm.face([mm.v(p) for p in sections[-1]], ac, ref=(side*x, 3.5, front))
        if full_brow:
            # Dark outlet and short seams across the trough at both ends.
            for z, sign in ((back, 1), (front, -1)):
                span = [side*1.068, side*1.166]
                ribbon(mm, metal, y, span, z+sign*.092, z+sign*.193, .004)
                ribbon(mm, metal, y, [side*1.035, side*1.198], z+sign*1.19, z+sign*1.20, .003)


def radio(mm, ac, metal, z):
    """Short train radio on a round mounting, 31607 and 51001 viewed from above."""
    h = RN.roof_profile_y(0)
    RN.lathe(mm, metal, (0, h-.006, z), (0, 1, 0),
             [(.126, 0), (.126, .019), (.108, .028), (.101, .094), (.098, .099), (0, .099)],
             seg=20, cap0=False)
    RN.cyl(mm, ac, (0, h+.093, z), (0, h+.112, z), .073, seg=16, caps=(False, True))
    for s in (-1, 1):
        RN.cyl(mm, metal, (s*.054, h+.11, z), (s*.054, h+.126, z), .012, seg=6)
    # Tapered post and the flag turned back towards the air conditioner.
    prof = [(.047, .105), (.037, .314), (.024, .332), (-.162, .332),
            (-.174, .322), (-.167, .281), (-.039, .265), (-.048, .105)]
    faces = [[(x, h+y, z+u) for u, y in prof] for x in (-.024, .024)]
    for side in faces:
        mm.face([mm.v(p) for p in side], ac, ref=(0, h+.17, z))
    for i in range(len(prof)-1):
        # Use a point inside the horizontal flange for its underside.
        centre = (0, h+.299, z-.06) if 2 <= i <= 5 else (0, h+.16, z)
        strip(mm, ac, faces[0][i:i+2], faces[1][i:i+2], centre)


def end_flashing(mm, mat, kind, height, half_width=1.4):
    """Folded weather cap at a gangway end. The lower edge meets the body."""
    xs = sorted({s*x for x, h in RN._PROFILE if h > 3.49 and x <= half_width for s in (-1, 1)})
    y = RN.roof_profile_y
    for s in ((-1,) if kind == 'cab' else (-1, 1)):
        for z, ref in ((9.686, 9.705), (9.705, 9.686)):
            strip(mm, mat, [(x, y(x)-.015, s*z) for x in xs],
                  [(x, y(x)+height, s*z) for x in xs], (0, 3.5, s*ref))
        ribbon(mm, mat, y, xs, s*9.686, s*9.705, height)


def _slots(style):
    """Half a guard, inner to outer. Each band runs either way from
    the centre of the fan. Measurements in fitdata/tobu/punches.py and
    guard80000.py. The ends form steps, without a raised circular rim.
    """
    if style == '30000':
        spans = [370]*4+[345]*3+[325]*2+[300, 280, 255, 230, 180, 100]
        for i, span in enumerate(spans):
            a = .0155+i*.0233
            yield a, a+.0183, [(.0135, span*.001)]
    else:
        assert style == '80000'
        # Two outer transverse bars centred at +/-268 mm. The seven
        # shortest slots on each side end before the outer bars.
        spans = [422]*9+[394]*3+[355]*2+[330]*2+[252]*3+[236, 202, 170, 144]
        pitch = .3845/23
        for i, span in enumerate(spans):
            a = .0115+i*pitch
            bands = [(.017, min(span, 252)*.001)]
            if span > 252:
                bands.append((.284, span*.001))
            yield a, a+pitch-.005, bands


def punched_panel(mm, ac, y, xs, z, radius, start, seam, end, style='30000'):
    """Match the slot edges to the rest of the lid. On 31607 share the
    cross-cut at the access panel seam with both shoulders.
    """
    half = xs[-1]
    stops = [radius]+[x for a, b, _ in _slots(style) for x in (a, b)]
    cuts = sorted(side*x for side in (-1, 1) for x in stops)
    for lo, hi in [(start, z-half), (z+half, end)]:
        near, far = (hi, lo) if hi < z else (lo, hi)
        if style == '80000':
            # Dense strips already sample the arch. Inserting extra
            # stations here can leave slivers on the quantisation grid.
            full = [(x, mm.v((x, y(x), near))) for x in [-half, *cuts, half]]
            ends = [(x, mm.v((x, y(x), far))) for x in xs]
            join_rows(mm, ac, full, ends, (0, 0, z))
            continue
        if lo < seam < hi:
            ribbon(mm, ac, y, xs, seam, far, 0)
            far = seam
        for a, b in zip(xs, xs[1:]):
            full = [(x, mm.v((x, y(x), near))) for x in subspan(cuts, a, b)]
            ends = [(x, mm.v((x, y(x), far))) for x in (a, b)]
            join_rows(mm, ac, full, ends, (0, 0, z))


def _punched_cover(mm, ac, metal, y, xs, z, radius, style):
    half = xs[-1]
    for side in (-1, 1):
        def bridge(x0, left, x1, right):
            # Under a pixel in chase, the 5 mm webs beat against the
            # screen grid. Tone down the thin strips only. Leave the
            # full lid finish on all three crossbars and the perimeter.
            count = min(len(left), len(right)) if style == '80000' else 0

            def edge(x, bands, end=0):
                cuts = [t for row in bands for t in row]+[half]
                # One slot may end before its neighbour's outer bar.
                # Reuse all remaining stations on each side of the web.
                ends = [end*t for t in cuts[2*count-1:]] if end else [-t for t in reversed(cuts)]+cuts
                if end < 0:
                    ends.reverse()
                return [(u, mm.v((side*x, y(x), z+u))) for u in ends]

            if not count:
                join_rows(mm, ac, edge(x0, left), edge(x1, right), (0, 0, z))
                return
            # The mesh builder welds coincident vertices. A per-vertex
            # crease here would also shade the adjacent solid panels.
            layers = mm.bm.faces.layers.float
            finish = layers.get('panel_ao') or layers.new('panel_ao')
            xx = [side*x0, side*x1]
            cross = right[0][0]
            ribbon(mm, ac, y, xx, z-cross, z+cross, 0)
            for end in (-1, 1):
                for i, (u, v) in enumerate(zip(left, right)):
                    if i:
                        ribbon(mm, ac, y, xx, z+end*right[i-1][1], z+end*v[0], 0)
                    points = [(xx[0], y(x0), z+end*t) for t in u]
                    points += [(xx[1], y(x1), z+end*t) for t in reversed(v)]
                    face = mm.face([mm.v(p) for p in points], ac, ref=(0, 0, z))
                    face[finish] = .45
                join_rows(mm, ac, edge(x0, left, end), edge(x1, right, end), (0, 0, z))

        last, previous = 0, ()
        for a, b, bands in _slots(style):
            bridge(last, previous, a, bands)
            last, previous = b, bands
            xx = [side*x for x in subspan(xs if style == '30000' else [], a, b)]
            # The 83505 plate is seen at a grazing angle. A vertical
            # 4 mm cut darkens individual pixels along the long edge.
            # Allow the punch to open out on the underside. Both the
            # 1.3 mm flare and the thickness are estimates. Keep the
            # outline at the surface and close the ends on the same ring.
            lower = [xx[0]-side*.0013, xx[-1]+side*.0013] if style == '80000' else xx
            cross = bands[0][0]
            ribbon(mm, ac, y, xx, z-cross, z+cross, 0)
            for end in (-1, 1):
                for i, (start, stop) in enumerate(bands):
                    t0, t1 = z+end*start, z+end*stop
                    next_edge = bands[i+1][0] if i+1 < len(bands) else half
                    ribbon(mm, ac, y, xx, t1, z+end*next_edge, 0)
                    # Thin exposed edges of the punched skin above the open well.
                    for x, u in ((xx[0], lower[0]), (xx[-1], lower[-1])):
                        strip(mm, metal, [(x, y(x), t) for t in (t0, t1)],
                              [(u, y(u)-.004, t) for t in (t0, t1)],
                              (2*x-side*(a+b)/2, y(x), z))
                    for t in (t0, t1):
                        strip(mm, metal, [(x, y(x), t) for x in xx],
                              [(x, y(x)-.004, t) for x in lower],
                              (0, y(0), 2*t-(t0+t1)/2))
        bridge(last, previous, radius, ())
        ribbon(mm, ac, y, [side*x for x in subspan(xs, radius, half)], z-half, z+half, 0)


def _brace_50000(mm, ac, y, xs, z, radius):
    """51001-45: the fasteners rise with the crown, not a straight chord.
    The distance to the cover includes space for both layers of wire.
    """
    def arc(material, lo, hi, half, depth, bottom, caps):
        xx = subspan(xs, lo, hi)
        ribbon(mm, material, y, xx, z-half, z+half, -depth)
        for edge in (z-half, z+half):
            strip(mm, material, [(x, y(x)-bottom, edge) for x in xx],
                  [(x, y(x)-depth, edge) for x in xx], (0, y(0), z))
        if caps:
            for x in (lo, hi):
                strip(mm, material, [(x, y(x)-bottom, u) for u in (z-half, z+half)],
                      [(x, y(x)-depth, u) for u in (z-half, z+half)], ((lo+hi)/2, y(0), z))

    arc('tu_light', -radius, radius, .013, .023, .037, False)
    for x in (-.258, 0., .258):
        arc(ac, x-.016, x+.016, .016, .016, .024, True)


def fan(mm, mats, y, xs, z, radius, style):
    """Guard and impeller in a round well cut through the curved deck.
    The matching outer rectangle replaces a piece of the barrel on each side of the centre line.
    Each radial segment starts at a vertex of the surrounding deck.
    """
    AC, METAL, DARK = mats
    punched = style in ('30000', '80000')
    margin = 6 if punched else 4
    right = xs[-margin-1]
    quarter = xs[margin:-margin-1]
    edge = [(x, -right) for x in quarter]
    edge += [(right, x) for x in quarter]
    edge += [(-x, right) for x in quarter]
    edge += [(-right, -x) for x in quarter]
    floor = y(0)-(.155 if style == '30000' else .173)

    def ring(r, lift, base=False):
        line = []
        for x, u in edge:
            # 83505: the ends of the long slots form a flattened arc.
            # Widen the top of the throat only. The impeller stays round.
            if not base and style == '80000':
                k = .428/(x**4+u**4)**.25
            else:
                k = r/math.hypot(x, u)
            line.append((x*k, floor if base else y(x*k)+lift, z+u*k))
        return line+[line[0]]

    well = radius+.014 if punched else radius-.005
    if punched:
        # On the 80000 continue the light sheet down the 4 mm cuts.
        # The other hardware finish gets folded into dark running gear
        # and left isolated black pixels on the bright guard in chase.
        edge_finish = AC if style == '80000' else METAL
        _punched_cover(mm, AC, edge_finish, y, xs[margin:-margin], z, radius, style)
        prev = ring(well, -.004)
    else:
        prev = [(x, y(x), z+u) for x, u in edge+[edge[0]]]
        for r, h, mat in ((radius+.016, 0, AC), (radius+.009, .006, AC),
                          (radius, .006, AC), (well, -.004, METAL)):
            cur = ring(r, h)
            # The inner return drops 10 mm over 5 mm. The nearby floor
            # centre is above its extended plane on all three guards.
            # Use a point below that plane to keep the bevel facing up.
            strip(mm, mat, prev, cur, (0, 0, z))
            prev = cur
    def lining(upper, lower, material=AC):
        # The inside faces point to the shaft.
        for i, (a, b) in enumerate(zip(upper, upper[1:])):
            mm.face([mm.v(v) for v in (a, b, lower[i+1], lower[i])], material,
                    ref=(2*a[0], floor, z+2*(a[2]-z)))

    if style == '50000':
        # Silver shoulder inside the cylindrical throat below the mesh.
        # Its drop and the width of the returned lip are estimates.
        outer = [(x, y(0)-.059, t) for x, _, t in prev]
        lining(prev, outer, METAL)
        well -= .016
        prev = [(x, y(0)-.069, t) for x, _, t in ring(well, 0)]
        strip(mm, AC, outer, prev, (0, 0, z))
    # The guard leaves the far inside wall visible in chase. A polished
    # finish there caught the sky as a white arc. Keep it on the deck,
    # but use the existing brushed finishes inside. The actual finish
    # is uncertain. Compare fitdata/tobu/fans.py and guard-pixels.cjs.
    # On the 50000 keep the silver lip between the two bands. Below
    # it the same broad highlight as above ran over the darker blades.
    bottom = ring(well, 0, True)
    if style == '80000':
        # A bright lining all round shows as a white arc behind the
        # middle slots. Carry the matte collar to the floor across the
        # upright middle half of each side. The four corners, folded
        # inwards to meet the round fan, keep the lighter lower finish.
        # The division and both finishes are estimates for 83505.
        middle = [tuple((p+q)*.5 for p, q in zip(a, b)) for a, b in zip(prev, bottom)]
        lining(prev, middle, 'tg_frame')
        side = len(quarter)
        quarter_span = side//4
        for start in range(0, len(edge), side):
            for a, b, mat in ((0, quarter_span, AC),
                              (quarter_span, side-quarter_span, 'tg_frame'),
                              (side-quarter_span, side, AC)):
                span = slice(start+a, start+b+1)
                lining(middle[span], bottom[span], mat)
    else:
        lining(prev, bottom, 'tu_body')
    # Close on the actual lower polygon. A separate 64-gon left a slit
    # at the foot of the wall. DARK is exported on the car body, whose
    # quantisation grid differs from the one used for this assembly.
    # Keep the plate on the same grid and shade only its upper surface.
    layers = mm.bm.faces.layers.float
    shadow = layers.get('panel_ao') or layers.new('panel_ao')
    # 83505: light is visible below the blades. See guard80000.py.
    backing = AC if style == '80000' else METAL
    plate = mm.face([mm.v(p) for p in bottom[:-1]], backing, ref=(0, floor-.01, z))
    if style != '80000':
        plate[shadow] = .90
    blade_mat = {'50000': DARK, '80000': AC}.get(style, 'tu_light')
    for k in range(7):
        angle = 2*math.pi*k/7
        blade = [(.14, 0, .05), (.77, .23, .075), (.94, .14, .068),
                 (.94, -.23, .041), (.71, -.41, .027), (.14, -.47, .034)]
        vs = [mm.v((radius*r*math.cos(angle+a), floor+h, z+radius*r*math.sin(angle+a)))
              for r, a, h in blade]
        for i in range(1, len(vs)-1):
            mm.face([vs[0], vs[i], vs[i+1]], blade_mat,
                    ref=(0, floor-.5, z))
    # On 51001 the cap is much narrower than the base of the impeller.
    profile = ([(.065, 0), (.065, .066), (.024, .085), (.022, .093), (0, .093)]
               if style == '50000' else [(.094, 0), (.094, .091), (.074, .107), (0, .11)])
    finish = [DARK, DARK, 'tu_light', AC] if style == '50000' else None
    RN.lathe(mm, AC, (0, floor, z), (0, 1, 0), profile, seg=20, cap0=False, mats=finish)
    if punched:
        return
    # Pressed ribs carry a darker fine mesh. In chase, the wires are only
    # a fraction of a pixel across. Use subdued finishes; the two
    # directions in the photo of 51001 differ in width and brightness.
    # 51001, image 45: about 30 spaces across the opening. One crossbar
    # sits under the finer grille with a plate in the middle and two fixings.
    if style == '50000':
        _brace_50000(mm, AC, y, xs, z, radius)
    # 90000, page 27: roughly 20 x 34 mm, seven rows per heavy bar.
    wire_size = (.0038, .0035) if style == '50000' else (.005, .005)
    nx, nz = (15, 15) if style == '50000' else (30, 17.5)
    for k in range(1-nx, nx):
        x = k*radius/nx
        half = math.sqrt(radius**2-x**2)
        rib = style != '50000' and k == 0
        # Offset the two wire layers by more than the quantisation step
        # even at the steepest point of the grille. A 0.5 mm offset left
        # the two metals on the same plane in the delivered mesh.
        h = y(x)-(.002 if rib else .010)
        width, thickness = (.022, .008) if rib else wire_size
        RN.beam(mm, AC if rib else 'tu_light', (x, h, z-half), (x, h, z+half), width, thickness, caps=False)
    last = math.ceil(nz)-1
    for k in range(-last, last+1):
        u = k*radius/nz
        half = math.sqrt(radius**2-u**2)
        xx = subspan(xs, -half, half)
        rib = style != '50000' and k % 7 == 0
        width = .0015 if style == '50000' else (.014 if rib else .0025)
        metal = METAL if style == '50000' else 'tu_body'
        ribbon(mm, AC if rib else metal, y, xx, z+u-width, z+u+width, .006 if rib else -.003)

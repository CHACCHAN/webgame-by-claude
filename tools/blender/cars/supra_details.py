"""
Details of the Supra laid on the finished shell: lamps (head, indicators, fog, side repeaters, the rear clusters in the
garnish, the high-mount stop lamp), plates, the hoop rear wing, door mirrors, wipers, door handles, the exhaust, shut
lines, and the interior seen through the glass. Left-hand parts are built once and mirrored.

Positions measured on the reference photos as noted in supra_parts; the interior is estimated (JDM, right-hand drive).
"""
import math

import bmesh
import numpy as np
from mathutils import Matrix, Vector

import supra_kit as K
import supra_body as BD
from supra_parts import (Frame, surface_patch, rings_of, headlamp_outline, headlamp_frame, HEAD_DEPTH, TAIL_C, TAIL_D, TAIL_E1,
                         OUTLINES)

# atlas cells of lamps.png (as supra_textures.CELLS)
CELLS = {
    'indicator_front': (0.0, 0.75, 0.5, 1.0),
    'amber': (0.5, 0.75, 1.0, 1.0),
    'reverse': (0.0, 0.5, 0.25, 0.75),
    'fog': (0.25, 0.5, 0.5, 0.75),
    'stop': (0.5, 0.5, 1.0, 0.75),
    'reflector': (0.0, 0.25, 0.5, 0.5),
    'amber_round': (0.5, 0.25, 0.75, 0.5),
}


def disc_lens(part, mat, c, n, r, dome=0.006, seg=18, uvbox=(0, 0, 1, 1), up=Vector((0, 1, 0)), seat=0.):
    """a round domed lens at c facing n"""
    n = Vector(n).normalized()
    a = up - n * up.dot(n)
    if a.length < 1e-4:
        a = Vector((1, 0, 0)) - n * n.x
    a.normalize()
    b = n.cross(a)
    u0, v0, u1, v1 = uvbox
    rings = [(1.0, 0.0), (0.7, dome * 0.6), (0.35, dome * 0.92)]
    rows = []
    for f, h in rings:
        rows.append([(Vector(c) + (a * math.cos(t) + b * math.sin(t)) * r * f + n * h, (math.cos(t) * f, math.sin(t) * f))
                     for t in (2 * math.pi * k / seg for k in range(seg))])
    centre = (Vector(c) + n * dome, (0.0, 0.0))
    vs = [[part.vert(p) for p, _ in row] for row in rows]
    if seat:
        # Small reflectors and plate bolts have no separate bezel.
        base = [part.vert(p - n * seat) for p, _ in rows[0]]
        for j in range(seg):
            part.face([base[j - 1], base[j], vs[0][j], vs[0][j - 1]], mat, smooth=False)
    cv = part.vert(centre[0])
    idx = part.slot(mat)

    def uv(q):
        return (u0 + (u1 - u0) * (0.5 + 0.5 * q[1]), v0 + (v1 - v0) * (0.5 + 0.5 * q[0]))
    for k in range(len(rows)):
        for i in range(seg):
            j = (i + 1) % seg
            if k + 1 < len(rows):
                q = [vs[k][i], vs[k][j], vs[k + 1][j], vs[k + 1][i]]
                quv = [rows[k][i][1], rows[k][j][1], rows[k + 1][j][1], rows[k + 1][i][1]]
            else:
                q = [vs[k][i], vs[k][j], cv]
                quv = [rows[k][i][1], rows[k][j][1], centre[1]]
            f = part.bm.faces.new(q)
            f.material_index = idx
            f.smooth = True
            f.normal_update()
            if (K.G(f.normal)).dot(n) < 0:
                f.normal_flip()
            for loop, qq in zip(f.loops, quv if f.verts[0] == q[0] else list(reversed(quv))):
                loop[part.uv].uv = uv(qq)


def oriented_box(part, mat, c, n, along, size, bevel=0.0):
    """a box at c with its local z on n, local x along `along` (game vectors)"""
    n = Vector(n).normalized()
    ax = (Vector(along) - n * Vector(along).dot(n)).normalized()
    ay = n.cross(ax)
    rot = Matrix((ax, ay, n)).transposed()
    part.box(mat, c, size, bevel=bevel, rot=rot)


def plate(part, mats, c, n, w=0.33, h=0.165, up=Vector((0, 1, 0))):
    """a Japanese plate (330 × 165 mm): a thin slab, its face textured"""
    n = Vector(n).normalized()
    ax = up.cross(n).normalized()           # plate's right as seen from the front... (u axis)
    ay = n.cross(ax)
    t = 0.004
    pts = []
    for (u, v) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        pts.append(Vector(c) + ax * u * w / 2 + ay * v * h / 2)
    front = [p + n * t for p in pts]
    part.face(front, mats['plate'], smooth=False, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)], out=n)
    # The flat plate spans a curved bumper. Return its upper edge to
    # the bumper above the opening, leaving the lower edge thin.
    if n.z > 0:
        pts[2:] = [p - n * .026 for p in pts[2:]]
        part.face(pts, mats['trim'], smooth=False, out=-n)
    for i in range(4):
        j = (i + 1) % 4
        part.face([pts[i], pts[j], front[j], front[i]], mats['trim'], smooth=False,
                  out=((pts[i] + pts[j]) / 2 - Vector(c)))
    if n.z < 0:
        oriented_box(part, mats['bezel'], c - n * .011, n, ax, (.345, .177, .026), bevel=.003)
        for side in (-1, 1):
            # Match the two existing holes in supra_textures.plate
            # (centres at 130 and 382, 35 down on a 512 by 256 plate).
            bolt = c + ax * (side * w * 126 / 512) + ay * (h * 93 / 256) + n * .005
            disc_lens(part, mats['satin'], bolt, n, .006, dome=.002, seg=10, seat=.002)
            oriented_box(part, mats['trim'], c + ax * (.105 * side) + ay * .089 - n * .003, n, ax,
                         (.063, .008, .016), bevel=.003)


# ------------------------------------------------------------------ lamps
# the unit's three lenses (u, v, radius in the lamp frame) and their circles in headlamp.png (x, y, r in pixels of
# 512 × 176): a big reflector inboard, two projectors outboard, all in the lower half of the unit
# (2026-11-10: ring centres and sizes traced on n07 and n14, carried back onto the body: lamps.py back)
HEAD_LENSES = [((-0.058, 0.002, 0.053), (117, 87, 64)), ((0.053, -0.007, 0.043), (270, 81, 52)),
               ((0.163, -0.012, 0.035), (403, 77, 43))]

HEAD_LIP = .026                 # rim height above the seat at the lower edge
HEAD_RIM_SCALE = 1.08
HEAD_RAKE = (.060, .036, .019)  # setback of the top of each reflector from its lower edge
LAMP_TOP = {}       # 3-D points along the head lamp's top edge (left), for the bonnet's shut line


def _ridge(q, width):
    return np.exp(-(q / width) ** 2)


def _optic(x, y, kind):
    """Stepped circular lenses. The clear and amber units show more of the silvered facets."""
    r, a = np.hypot(x, y), np.arctan2(y, x)
    row = (r * 8) % 1
    rays = (.5 + .5 * np.cos(28 * a)) * np.clip(r * 3, 0, 1)
    flutes = .21 * row + .13 * _ridge(row - .77, .13) - .27 * _ridge(row - .08, .093)
    caustic = np.cos(2 * a - .44) ** 8 * r + .5 * _ridge(y + .47, .048)
    if kind == 'red':
        power = .495 + flutes + .105 * rays + .16 * caustic + .34 * _ridge(r, .35)
        power = np.where(r < .776, power, .41 + .43 * rays + .15 * _ridge(r - .864, .04))
        power += .18 * _ridge(r - .80, .012) - .39 * _ridge(r - .75, .026)
    else:
        power = .265 + .32 * ((a * 12 / np.pi) % 1) + .16 * rays + .25 * caustic + .68 * flutes
        power = np.where(r < .32, .23 + .78 * _ridge(r, .185), power)
        power += .23 * _ridge(r - .34, .027) + .24 * _ridge(r - .846, .02)
    power = np.clip(power, .08, 1.)
    power = np.where(r < .936, power, .21 + .37 * _ridge(r - .968, .015))
    if kind == 'red':
        return np.stack((power, .08 * power + .41 * power ** 8, .06 * power + .17 * power ** 7), -1)
    if kind == 'amber_round':
        return np.stack((power * 1.28, .62 * power + .18 * power ** 4, .13 * power), -1)
    return power[..., None] * [.91, .97, 1.05]


def lamp_maps():
    """Keep the atlas dimensions and cell boundaries used by rearOptics.ts."""
    import car_common as CC
    x, y = np.meshgrid(*[((np.arange(320) + .5) / 160 - 1)] * 2)
    red = CC.new_image('taillamp', _optic(x, y, 'red'))
    atlas = np.full((512, 512, 3), .12, np.float32)
    for name, cell in CELLS.items():
        x0, y0, x1, y1 = [round(t * 512) for t in cell]
        u, v = np.meshgrid((np.arange(x1 - x0) + .5) / (x1 - x0), (np.arange(y1 - y0) + .5) / (y1 - y0))
        if name in ('reverse', 'amber_round', 'fog'):
            rgb = _optic(2 * u - 1, 2 * v - 1, name if name != 'fog' else 'red')
        elif name in ('stop', 'reflector'):
            # A row of small lenticular reflectors behind the stop strip, crossed
            # prismatic facets in the low return on the rear quarters.
            if name == 'stop':
                r = np.hypot((u * 18 % 1 - .5) * 2, (v - .5) * 2)
                level = .35 + .46 * _ridge(r, .55) + .23 * _ridge(r - .75, .12)
            else:
                level = .48 + .32 * ((u * 19 + v * 3) % 1) - .17 * ((u * 19 - v * 3) % 1)
            rgb = level[..., None] * [1, .12, .09]
        else:
            gold = .45 + .27 * (u * 32 % 1) + .17 * (v * 5 % 1) + .14 * _ridge(v - .44, .07)
            rgb = gold[..., None] * [1.1, .59, .13]
            if name == 'indicator_front':
                rgb = np.where((u < .6)[..., None], rgb, gold[..., None] * [.94, .99, 1.03])
        atlas[y0:y1, x0:x1] = rgb
    # The three measured front cells use a common scale. The inboard bulb shield
    # is fluted, the outboard two have thick convex glass and a cool lower return.
    head = np.full((264, 768, 3), .08, np.float32)
    u, v = np.meshgrid((np.arange(768) + .5) / 1.5, 176 - (np.arange(264) + .5) / 1.5)
    for k, (_, (px, py, pr)) in enumerate(HEAD_LENSES):
        x, y = (u - px) / pr, (v - py) / pr
        r = np.hypot(x, y)
        if not k:
            rgb = _optic(x, y, 'clear')
        else:
            level = .15 + .44 * _ridge(r, .50) + .42 * _ridge(y + .46, .14) + .32 * _ridge(r - .84, .045)
            level += .45 * _ridge(np.hypot(x + .32, y - .35), .18) + .21 * _ridge(y - .34, .07)
            rgb = level[..., None] * [.75, .89, 1.07]
        head = np.where((r < .98)[..., None], rgb, head)
    return CC.new_image('headlamp', head), red, CC.new_image('lamps', atlas)


def _collar(part, mats, c, n, profile, seg=32, seat=None):
    """Turn a section (radius, height above the lens seat, finish) round a lamp's own axis."""
    up = (Vector((0, 1, 0)) - n * n.y).normalized()
    across = n.cross(up)
    directions = [up * math.cos(math.tau * k / seg) + across * math.sin(math.tau * k / seg) for k in range(seg)]
    prev = None
    for radius, height, finish in profile:
        points = [c + n * height + d * radius for d in directions]
        if seat is not None and prev is None:
            # Seat the skirt on the curved tail. A flat rim clears the
            # panel at the ends of the lens, even above the smoked cover.
            points = [K.project(seat, p, n, back=.05)[0] - n * .001 for p in points]
        row = [part.vert(p) for p in points]
        if prev:
            for j in range(seg):
                part.face([prev[j - 1], prev[j], row[j], row[j - 1]], mats[finish])
        prev = row


def _seal(part, mats, bvh, fr, outer, inner, edge, under_glass=False):
    """Roll the lip over a narrow rubber reveal. Both loops follow the same curved panel."""
    rows = []
    # The stop lamp shares the last loop. The smoked cover is quantised
    # separately, so the lip needs to extend under the glass.
    seat = (1.11, .002) if under_glass else (1., .003)
    for t, h in ((0., -.001), (.17, .0026), (.43, .004), (.76, .0047), seat):
        row = []
        for a, b in zip(outer, inner):
            p, n = fr.hit(bvh, *Vector(a).lerp(Vector(b), t))
            row.append(p + n * h)
        rows.append(row)
    for a, b, finish in zip(rows, rows[1:], ('trim', 'trim', 'bezel', edge)):
        part.grid([a, b], mats[finish], closed=True)


def lamps(left, part_r, mats, bvh, bvh_cut):
    """left-hand lamps into `left` (mirrored later); the red lenses go to part_r too (left only)"""
    lm = mats['lamps']
    # head lamp: a teardrop recess in the wing top (cut in supra_parts: a dark grey housing) filled with three chrome
    # reflector bowls in thin bright bezels, a bulb shield in the inboard one, projector lenses in the others; the
    # shield and the lenses are `headlight` (they glow at night and the chrome bowls round them mirror the glow)
    fr = headlamp_frame(bvh)
    out = headlamp_outline()
    LAMP_TOP['pts'] = [fr.hit(bvh, u, v)[0] for u, v in out if v > 0.05]
    LAMP_TOP['frame'] = fr
    hl = mats['headlight']
    for k, ((u, v, r), (px, py, pr)) in enumerate(HEAD_LENSES):
        p, _n = fr.hit(bvh, u, v)
        n = fr.d
        floor = p - n * HEAD_DEPTH
        box = ((px - pr) / 512, 1 - (py + pr) / 176, (px + pr) / 512, 1 - (py - pr) / 176)
        OUTLINES[f'hl_e{k}'] = ('disc', floor + n * HEAD_LIP, n, r * HEAD_RIM_SCALE)
        _reflector(left, mats, floor, fr, r, k)
        height, radius = (.010, .40) if k == 0 else (.012, .62)
        disc_lens(left, hl, floor + n * height, n, r * radius, dome=.008, seg=20, uvbox=box)
    # the black rubber seal round the unit
    rim = [(u * 1.012 + (0.003 if u > 0 else -0.003), v * 1.03 + (0.003 if v > 0 else -0.003)) for u, v in out]
    # Roll the seal into the recess. The lip must cover the cut even
    # where the wing's normal points away from the wall of the lamp.
    rows = []
    for t, h in ((0., -.001), (.15, .0013), (1.12, .0013), (1.20, -.003)):
        row = []
        for a, b in zip(rim, out):
            p, _ = fr.hit(bvh, *Vector(a).lerp(Vector(b), t))
            row.append(p + fr.d * h)
        rows.append(row)
    left.grid(rows, mats['trim'], closed=True, flip=True)
    OUTLINES['hl'] = ('surf', fr, rim)
    # front indicator (late model): a capsule set in the top of the bumper's corner opening (supra_parts.CORNER_DUCT),
    # amber inboard, clear outboard, in a thin bright rim, a little behind the bumper face
    # (2026-11-10: the rim traced on n07 and n14, carried back onto the body: 0.19 x 0.064, 1.2 cm inboard)
    fr = Frame((0.585, 0.447, 2.0), (0.50, 0.0, 1.0), e1=(1.0, 0.0, -0.5))
    ind = K.resample(K.rounded_rect(-0.012, 0.002, 0.180, 0.054, 0.020, 6), 56, closed=True)
    ind_rim = K.resample(K.rounded_rect(-0.012, 0.002, 0.190, 0.064, 0.025, 6), 56, closed=True)
    # The face extends just under the rim. On a shared edge traffic
    # simplification collapses the whole lens into the chrome surround.
    surface_patch(left, bvh, ind, fr, lm, lift=-.002, uvbox=CELLS['indicator_front'], n_rings=4)
    # Return the rim into the duct wall and close on the lens.
    outer = [p - n * .0015 for p, n in (fr.hit(bvh, u, v) for u, v in ind_rim)]
    lip = [(u - .01 * (u + .012), v - .035 * (v - .002)) for u, v in ind]
    edge = [fr.hit(bvh, u, v) for u, v in lip]
    left.grid([outer, [p - n * .0014 for p, n in edge], [p - n * .0028 for p, n in edge]], mats['chrome'], closed=True)
    left.grid([[p - fr.d * .060 for p in outer], outer], mats['housing'], closed=True)
    OUTLINES['ind'] = ('surf', fr, ind_rim)
    # amber side marker on the bumper's flank, side repeater on the front wing
    fr = Frame((0.86, 0.50, 1.72), (1.0, 0.0, 0.35), e1=(0.35, 0, -1))
    surface_patch(left, bvh, K.rounded_rect(0.0, 0.0, 0.085, 0.026, 0.013, 5), fr, lm, lift=0.003,
                  uvbox=CELLS['amber'], wrap=True)
    fr = Frame((0.88, 0.69, 0.98), (1, 0, 0), e1=(0, 0, -1))
    surface_patch(left, bvh, K.ellipse(0, 0, 0.034, 0.012, 16), fr, lm, lift=0.0025, uvbox=CELLS['amber'], wrap=True)
    # rear clusters: a pill-shaped unit laid flush on the tail, its clear smoked cover (the game's glass) over four round
    # lenses (inboard reverse, two red, outboard amber) in thin bright rings, a black seal round it, the outer end
    # wrapping round the corner (n05, n06, n15: the lenses nearly touch)
    # (2026-11-10: the seal and the lenses traced on n05, n06, n15 and carried back onto the body: the unit 0.126 tall,
    # lenses Ø 0.094 ~0.10 apart; n05 (square on) would have them 0.12 apart, n06 / n15 0.10: between, nearer these)
    us = (-0.172, -0.070, 0.036, 0.147)
    kinds = ('reverse', 'red', 'red', 'amber_round')
    R = 0.044
    fr = Frame(TAIL_C, TAIL_D, e1=TAIL_E1)
    house = K.resample(K.rounded_rect(-0.014, 0.0, 0.472, 0.112, 0.056, 10), 88, closed=True)
    # Pair the upper and lower halves of the capsule. Short columns
    # follow the tail's wrap without a fan of long facets at either end.
    columns = []
    for i in range(len(house) // 2 + 1):
        a, b = Vector(house[-i]), Vector(house[i])
        column = []
        for j in range(7):
            p, n = fr.hit(bvh, *a.lerp(b, j / 6))
            column.append(p + n * .003)
        columns.append(column)
    left.grid(columns, mats['glass'])
    ring = K.resample(K.rounded_rect(-0.014, 0.0, 0.486, 0.126, 0.063, 10), 88, closed=True)
    _seal(left, mats, bvh, fr, ring, house, 'bezel', under_glass=True)
    OUTLINES['tl'] = ('surf', fr, ring)
    for k, (u, kind) in enumerate(zip(us, kinds)):
        p, n = fr.hit(bvh, u, 0.0, strict=True)
        if p is None:
            continue
        OUTLINES[f'tl_{k}'] = ('disc', p + n * 0.004, n, R + 0.003)
        top = p + n * 0.004
        colour = {'red': 'ruby', 'reverse': 'satin', 'amber_round': 'honey'}[kind]
        _collar(left, mats, top, n, [(.049, -.005, None), (.048, .0005, 'bezel'),
                                     (.0465, .002, 'satin'), (.045, .0024, 'chrome'),
                                     (.0431, .002, 'bezel'), (.0418, .0002, colour)], seg=36, seat=bvh)
        if kind == 'red':
            disc_lens(part_r, mats['taillight'], top, n, R - 0.001, dome=0.005, seg=28)
        else:
            disc_lens(left, lm, top, n, R - 0.001, dome=0.005, seg=28, uvbox=CELLS[kind])
    # the small round reflector at the inner end
    p, n = fr.hit(bvh, -0.238, -0.004, strict=True)
    if p is not None:
        disc_lens(left, mats['chrome'], p + n * 0.004, n, 0.011, dome=0.002, seg=12, seat=.005)
    # red reflector low on the bumper's flank
    fr = Frame((0.84, 0.50, -1.97), (1.0, 0, -0.35), e1=(0.3, 0, 1))
    surface_patch(left, bvh, K.rounded_rect(0, 0, 0.11, 0.028, 0.012, 4), fr, lm, lift=0.003,
                  uvbox=CELLS['reflector'], wrap=True)


def bezel(part, mat, c, n, r, depth, seg=24):
    """a short black tube (open at the back) with a flat front ring: the raised bezel round a tail lens"""
    n = Vector(n).normalized()
    a = Vector((0, 1, 0)) - n * n.y
    a.normalize()
    b = n.cross(a)
    ring = [(a * math.cos(t) + b * math.sin(t)) for t in (2 * math.pi * k / seg for k in range(seg))]
    back = [Vector(c) + d * r for d in ring]
    front = [Vector(c) + d * r + n * depth for d in ring]
    inner = [Vector(c) + d * (r - 0.006) + n * depth for d in ring]
    for k in range(seg):
        j = (k + 1) % seg
        part.face([back[k], back[j], front[j], front[k]], mat, smooth=True, out=ring[k])
        part.face([front[k], front[j], inner[j], inner[k]], mat, smooth=False, out=n)


def _reflector(part, mats, floor, fr, r, k):
    """One sweep from the housing wall through the rim and bowl to the bulb shield or projector.
    Set the top back under the bonnet, keeping the rim planar and round in the lamp frame.
    The tilt dies away at the lens, which keeps its own height and axis."""
    # Radius in units of r, height above the floor, fraction of the rim's rake, finish.
    seg, rim = 28, HEAD_RIM_SCALE
    profile = [(rim, -.080, 0., None), (rim, HEAD_LIP, 1., 'housing'), (1.075, .027, 1., 'bezel'),
               (1.035, .028, 1., 'satin'), (1., HEAD_LIP, 1., 'chrome'), (.78, .016, .78, 'chrome')]
    if k == 0:
        profile += [(.52, .010, .64, 'chrome'), (.40, .009, .49, 'chrome'),
                    (.40, .010, 0., 'chrome'), (.38, .009, 0., 'chrome')]
    else:
        profile += [(.76, .010, .76, 'chrome'), (.76, .009, 0., 'housing'),
                    (.73, .011, 0., 'bezel'), (.66, .013, 0., 'chrome'), (.60, .012, 0., 'bezel')]
    prev = None
    for radius, height, rake, finish in profile:
        row = []
        for j in range(seg):
            a = math.tau * j / seg
            v = radius * math.cos(a)
            h = height - HEAD_RAKE[k] * rake * (.5 + v / (2 * rim))
            row.append(part.vert(floor + fr.e2 * (r * v) - fr.e1 * (r * radius * math.sin(a)) + fr.d * h))
        if prev:
            for j in range(seg):
                part.face([prev[j - 1], prev[j], row[j], row[j - 1]], mats[finish])
        prev = row


def _disc(part, mat, c, n, r, seg=20):
    n = Vector(n).normalized()
    a = Vector((0, 1, 0)) - n * n.y
    a.normalize()
    b = n.cross(a)
    pts = [Vector(c) + (a * math.cos(t) + b * math.sin(t)) * r for t in (2 * math.pi * k / seg for k in range(seg))]
    part.face(pts, mat, smooth=False, out=n)


def _ring(part, mat, c, n, r0, r1, seg=20):
    n = Vector(n).normalized()
    a = Vector((0, 1, 0)) - n * n.y
    a.normalize()
    b = n.cross(a)
    for k in range(seg):
        t0, t1 = 2 * math.pi * k / seg, 2 * math.pi * (k + 1) / seg
        q = [Vector(c) + (a * math.cos(t) + b * math.sin(t)) * r for t, r in ((t0, r0), (t1, r0), (t1, r1), (t0, r1))]
        part.face(q, mat, smooth=False, out=n)


def _ring_strip(part, bvh, outer, inner, fr, mat, lift):
    """a band on the surface between two outlines with the same point count"""
    o = [fr.hit(bvh, u, v) for u, v in outer]
    i = [fr.hit(bvh, u, v) for u, v in inner]
    # Take the sides of the polished rings back into the metal.
    rows = [[p + n * h for p, n in loop] for loop, h in ((o, -.001), (o, lift), (i, lift), (i, -.001))]
    part.grid(rows, mat, closed=True)


def emblem(part, mats, bvh, fr, w):
    """an oval badge w wide: an outer oval ring, a wide flat oval in its upper half and a narrow upright oval across
    both (thin chrome rings laid on the surface)"""
    a = w / 2
    t = 0.085 * a
    for k, (cx, cy, ra, rb) in enumerate(((0.0, 0.0, a, 0.68 * a), (0.0, 0.22 * a, 0.70 * a, 0.30 * a),
                                          (0.0, -0.10 * a, 0.25 * a, 0.56 * a))):
        outer = K.ellipse(cx, cy, ra, rb, 40)
        inner = K.ellipse(cx, cy, ra - t, rb - t, 40)
        _ring_strip(part, bvh, outer, inner, fr, mats['chrome'], lift=0.003 + 0.0005 * k)


# ------------------------------------------------------------------ wing
# the factory wing (late RZ): one blade of constant chord across the deck lid that turns down at its ends, in rounded
# corners, into two thin swept uprights standing on the lid's outer edges, with a clear gap under the blade. Measured
# on the photos with their solved cameras (rays onto the uprights' planes; outlines in fitdata/supra/wing.json, scored
# by lampscore.py on the wing pass of lamps.py), in the finished car's frame: the wing is built after the FFD as a
# rigid part (the field twisted it) and its feet go down into the fitted lid.
#   blade: chord line LE / TE heights at the centre and its drop to the corners, LE / TE z, thickness (n01 side view,
#          n06 / n15 edge-on, n05 from behind)
#   uprights: the trailing edge's x at the corner's foot and at the deck; the toe-out (the leading edge swung outboard
#          about the trailing edge, growing from the corner to toe_deg at the deck: n06 sees the far upright edge-on, n05
#          sees thin posts, and it reconciles the leading edge seen from outside (n06, n15) with n01's), thickness,
#          corner radius of the mid-line; leading / trailing edge z by height
#   (span, height and corner radius settled between the outlines and the silhouettes: n05's GrabCut silhouette wants
#    the corners rounder and lower than the traced n06 / n15 outlines, whose far uprights sit outboard of the near
#    ones' fit; 2026-11-10)
WING = dict(y_le=1.118, y_te=1.124, sag=0.010, z_le=-2.040, z_te=-2.245, tb=0.028,
            x_top=0.545, x_foot=0.550, toe_deg=8.0, tu=0.026, rc=0.15,
            le=((1.115, -2.040), (1.07, -1.975), (1.02, -1.895), (0.96, -1.790), (0.91, -1.640), (0.885, -1.585)),
            te=((1.13, -2.245), (1.10, -2.215), (1.06, -2.150), (1.01, -2.120), (0.94, -2.078), (0.87, -2.030)))


def _profile(table):
    """a smooth edge z(y) through the measured (y, z) pairs (y falling), clamped at the ends"""
    dense = K.catmull([(y, z) for y, z in table], 60, closed=False)
    ys = [p[0] for p in dense][::-1]
    zs = [p[1] for p in dense][::-1]

    def f(y):
        if y <= ys[0]:
            return zs[0]
        if y >= ys[-1]:
            return zs[-1]
        for k in range(len(ys) - 1):
            if ys[k] <= y <= ys[k + 1]:
                t = (y - ys[k]) / max(ys[k + 1] - ys[k], 1e-9)
                return zs[k] + (zs[k + 1] - zs[k]) * t
        return zs[-1]
    return f


def _half_thickness(u):
    """NACA 00xx half thickness per unit thickness (closed, crisp trailing edge)"""
    return 5.0 * (0.2969 * math.sqrt(u) - 0.1260 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4)


def wing(part, mats, bvh):
    """the wing's left half (mirrored): one aerofoil section swept along the hoop (blade across, corner, upright down
    into the lid) in a frame that turns with the path (thickness along the path's normal, chord fore and aft), so
    the surface carries no twist; the chord and thickness change only through the corner and down the uprights"""
    W = WING
    le_up, te_up = _profile(W['le']), _profile(W['te'])
    xb = W['x_top'] - W['rc']                       # the blade's straight part ends here
    yb_end = W['y_le'] - W['sag']
    yc = yb_end - W['rc']                           # corner centre height
    # the lid under the feet (fitted shell): leave 3 cm of travel below its lowest point there
    deck = []
    for z in (-1.56, -1.70, -1.85, -2.0, -2.06):
        p, _ = K.project(bvh, (W['x_foot'], 1.2, z), (0, 1, 0), back=0.5)
        if p is not None:
            deck.append(p.y)
    y_bot = (min(deck) if deck else 0.86) - 0.03
    path = []                                       # (x, y, w) w: 0 blade .. 1 upright
    for k in range(18):
        x = xb * k / 17
        path.append((x, W['y_le'] - W['sag'] * (x / xb) ** 2, 0.0))
    for k in range(1, 17):
        a = math.radians(90 - 90 * k / 16)
        t = k / 16
        path.append((xb + W['rc'] * math.cos(a), yc + W['rc'] * math.sin(a), t * t * (3 - 2 * t)))
    y_top = yc
    n_up = 30
    def toe(y):
        return math.radians(W['toe_deg']) * max(0.0, min(1.0, (y_top - y) / (y_top - 0.88)))
    for k in range(1, n_up + 1):
        t = k / n_up
        t = 1 - (1 - t) ** 1.6                      # denser towards the foot, where the edges sweep
        y = y_top + (y_bot - y_top) * t
        x_te = W['x_top'] + (W['x_foot'] - W['x_top']) * (y_top - y) / (y_top - y_bot)
        # Carry the frame on the trailing edge. Following the toed-out
        # leading edge also rotated the chord in height, doubling it back
        # through the upright where the toe reaches its limit.
        path.append((x_te, y, 1.0))
        if y <= y_bot + .020:                       # at least 1 cm below the lid
            break
    M = 14
    us = [0.5 * (1 - math.cos(math.pi * k / (M - 1))) for k in range(M)]
    rows = []
    for i, (x, y, w) in enumerate(path):
        a = path[max(0, i - 1)]
        b = path[min(len(path) - 1, i + 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(tx, ty)
        nx, ny = -ty / ln, tx / ln                  # blade: +y, upright: +x (outwards)
        zl = W['z_le'] + (le_up(y) - W['z_le']) * w
        zt = W['z_te'] + (te_up(y) - W['z_te']) * w
        th = W['tb'] + (W['tu'] - W['tb']) * w
        tilt = (W['y_te'] - W['y_le']) * (1 - w)
        sweep = abs(zt - zl) * math.tan(toe(y)) * w
        ring = []
        for u in us:                                # outer / upper surface, LE -> TE
            off = th * _half_thickness(u) + 0.004 * math.sin(math.pi * u) + tilt * u
            ring.append((x + sweep * (1 - u) + nx * off, y + ny * off, zl + (zt - zl) * u))
        for u in reversed(us[1:-1]):                # inner / lower surface, TE -> LE
            off = -th * _half_thickness(u) + 0.004 * math.sin(math.pi * u) + tilt * u
            ring.append((x + sweep * (1 - u) + nx * off, y + ny * off, zl + (zt - zl) * u))
        rows.append(ring)
    left = K.Part('wingL')
    left.grid(rows, mats['paint'], closed=True)
    left.bm.normal_update()
    # one orientation for the whole tube: the blade's upper surface faces up
    f0 = max(left.bm.faces, key=lambda f: K.G(f.calc_center_median()).y if K.G(f.calc_center_median()).x < 0.1 else -9)
    if K.G(f0.normal).y < 0:
        for f in left.bm.faces:
            f.normal_flip()
    part.absorb(left)
    part.absorb(left, mirror=True)


def build_wing(body, mats, shell, count):
    """the wing and the rear shut lines on the finished (fitted) body: rigid parts, not moved by the FFD"""
    bvh = K.bvh_of(shell)
    wp = K.Part('wing')
    wing(wp, mats, bvh)
    count['wing'] = wp.tris()
    # Keep the folded paint edge with the other post-fit paint, in the same draw.
    rear_seams(wp, mats, bvh)
    count['rear_seams'] = wp.tris() - count['wing']
    wp.build(body)


def seam(part, bvh, ctrl, mat, width=.0034, lift=.0015, step=.012, rolled=None):
    """a shut line through game points near the finished surface: a smooth curve through them, resampled every
    `step`, each sample pulled onto the surface (nearest point) and lifted along its normal; the strip's sides lie
    in the surface, so the line runs unbroken over the curved panels"""
    ln = sum((Vector(b) - Vector(a)).length for a, b in zip(ctrl, ctrl[1:]))
    dense = K.catmull([tuple(c) for c in ctrl], max(6, int(ln / step)), closed=False)
    hits = []
    for q in dense:
        loc, nrm, _, _ = bvh.find_nearest(K.B(*q))
        if loc is None:
            continue
        hits.append((K.G(loc), (K.G(nrm) - K.G(Vector((0, 0, 0)))).normalized()))
    prev = None
    for i, (p, n) in enumerate(hits):
        a = hits[max(0, i - 1)][0]
        b = hits[min(len(hits) - 1, i + 1)][0]
        t = (b - a).normalized()
        sd = t.cross(n).normalized()
        q = [part.vert(p + sd * (width / 2) + n * lift), part.vert(p - sd * (width / 2) + n * lift)]
        if rolled:
            q.extend([part.vert(p + sd * .004 + n * .0023), part.vert(p + sd * .009 - n * .0003)])
        if prev is not None:
            part.face([prev[0], q[0], q[1], prev[1]], mat)
            if rolled:
                for a, b in ((2, 0), (3, 2)):
                    part.face([prev[a], q[a], q[b], prev[b]], rolled)
        prev = q


# the hatch's and the bumper's shut lines at the rear quarters (left; mirrored), traced on n06 and n15 and carried
# onto the finished body by their cameras' rays (2026-11-10): the hatch's side edge running back along the deck under
# the wing's foot down onto the top of the lamp unit, and the bumper's joint from the unit's outer end straight down
# its corner. The photos show no gap along the bumper's top under the lamps (that line is a fold, not a joint).
HATCH_SIDE = ((0.618, 0.93, -1.42), (0.635, 0.895, -1.58), (0.635, 0.873, -1.75), (0.612, 0.862, -1.90),
              (0.585, 0.853, -1.99), (0.567, 0.845, -2.035), (0.565, 0.828, -2.062), (.565, .814, -2.09))
QUARTER = ((.631, .754, -2.064), (0.662, 0.752, -2.036), (0.680, 0.744, -2.026), (0.697, 0.721, -2.016), (0.713, 0.681, -2.010),
           (0.720, 0.624, -2.009), (0.725, 0.543, -2.008), (0.727, 0.461, -2.004), (0.724, 0.375, -1.995))


def _panel_image(paint, shade):
    """Share one greyscale mask with the runtime's clear-coat slot."""
    import car_common as CC
    nt = paint.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = CC.new_image('panel_seams', np.repeat(shade[..., None], 3, axis=-1))
    base = nt.nodes['Principled BSDF'].inputs['Base Color']
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 1
    mul.inputs[6].default_value = base.default_value
    nt.links.new(tex.outputs['Color'], mul.inputs[7])
    nt.links.new(mul.outputs[2], base)


def _panel_uv(design, fitted, faces):
    """Use the door outlines in the original side elevation and the two
    rear tracings on the fitted skin. The angled projections go round the
    quarter panel and down the rolled edge of the hatch."""
    u, v = np.meshgrid(np.arange(512) + .5, np.arange(256) + .5)
    ink = np.full(u.shape, 1e3)
    uv = np.zeros((*faces.shape, 2))
    # A single profile for long runs. The short radii are stored in their
    # own patches, so a bend can pass through the middle of a large face.
    ink[:32] = abs(u[:32] - 256) * (.42 / 512)
    ink[:32] += np.maximum(0, abs(v[:32] - 16) - 8) * .001

    def distance(a, b, path):
        d = np.full(a.shape, 1.e3)
        for (x, y), (xx, yy) in zip(path, path[1:]):
            dx, dy = xx - x, yy - y
            t = np.clip(((a - x) * dx + (b - y) * dy) / (dx * dx + dy * dy), 0, 1)
            da, db = a - x - t * dx, b - y - t * dy
            step = np.copysign(np.hypot(da, db), da * dy - db * dx)
            d = np.where(abs(d) < abs(step), d, step)
        return d

    def stripe(take, d):
        a = d[faces]
        sel = take & (a.max(1) > -.011) & (a.min(1) < .011)
        uv[sel, :, 0] = 256 + np.clip(a[sel], -.204, .204) * (512 / .42)
        uv[sel, :, 1] = 16

    def bend(test, a, b, point, pixel, radius, path, scale):
        at = np.stack((a - point[0], b - point[1]), axis=-1)[faces[test]]
        uv[test] = pixel + np.clip(scale * at, np.negative(radius), radius)
        area = (abs(u - pixel[0]) <= radius[0] + 2) & (abs(v - pixel[1]) <= radius[1] + 2)
        ink[area] = abs(distance(point[0] + (u[area] - pixel[0]) / scale,
                                 point[1] + (v[area] - pixel[1]) / scale, path))

    _, y, z = design.T
    cx, cy, cz = design[faces].mean(axis=1).T
    side = (abs(cx) > .62) & (cy < .96)
    # A single continuous cut from the mirror sail to the rear window reveal.
    door = [(.505, .895), (.50, .875), (.49, .80), (.475, .62), (.47, .45),
            (.462, .377), (.453, .332), (.439, .309), (.414, .299), (.367, .297),
            (.290, .296), (0., .296), (-.40, .296), (-.51, .297), (-.563, .298),
            (-.602, .303), (-.625, .319), (-.644, .353), (-.665, .415), (-.702, .550),
            (-.73, .70), (-.715, .82), (-.68, .90), (-.645, .925)]
    path = K.catmull(door, 280, closed=False)
    stripe(side & (cz > -.78) & (cz < .55) & (cy > .235) & ((cz < .15) | (abs(cx) > .682)),
           distance(z, y, path))
    for centre, row in ((.446, 88), (-.62, 200)):
        bend(side & (abs(cz - centre) < .109) & (abs(cy - .319) < .046),
             z, y, (centre, .319), (128, row), (118, 51), path, 780)
    # The fuel flap is on the right only.
    lid = K.rounded_rect(-1.62, .80, .170, .115, .030, 12)
    bend((cx < -.68) & (abs(cz + 1.62) < .116) & (abs(cy - .8) < .084),
         z, y, (-1.62, .8), (384, 104), (122, 65), lid + lid[:1], 817)

    x, y, z = fitted.T
    x = abs(x)
    cx, cy, cz = fitted[faces].mean(axis=1).T
    cx = abs(cx)
    hatch = [(.424, 1.105, -.947), (.491, 1.056, -1.063), (.564, .974, -1.25),
             *HATCH_SIDE, (.556, .794, -2.115)]
    # Long triangles span the width of the deck. Interpolating the
    # lateral offset preserves straight runs across those triangles.
    rail = np.asarray(K.catmull([(a, c + .48 * b) for a, b, c in hatch], 100, closed=False))[::-1]
    stripe((cx > .393) & (cx < .715) & (cz < -.981) & (cy > .785),
           x - np.interp(z + .48 * y, rail[:, 1], rail[:, 0]))
    # The lower end rolls into the underside. Follow the fold, clear of the marker.
    quarter = [(.610, .754, -2.08), *QUARTER, (.716, .32, -1.964), (.694, .24, -1.894)]
    rail = K.catmull([((a + c + 2) * .7071, b) for a, b, c in quarter], 70, closed=False)
    q = (x + z + 2) * .7071
    corner = (cx > .54) & (cz < -1.792) & (cy < .785)
    stripe(corner, distance(q, y, rail))
    bend(corner & (cy > .688) & (abs(q[faces].mean(1) - .46) < .086),
         q, y, (.46, .729), (384, 215), (120, 37), rail, 614)
    shade = 1 - .67 * np.exp(-(ink / .00158) ** 4) - .16 * np.exp(-(ink / .00286) ** 2)
    return uv / (512, 256), shade


def panel_seams(shell, mats, design):
    mesh = shell.data
    layer = mesh.uv_layers.active or mesh.uv_layers.new()
    points = np.asarray([tuple(K.G(v.co)) for v in mesh.vertices])
    paint = mats['paint']
    faces = [f for f in mesh.polygons if mesh.materials[f.material_index] == paint]
    count = max(len(f.vertices) for f in faces)
    indices = np.array([list(f.vertices) + [f.vertices[0]] * (count - len(f.vertices)) for f in faces])
    uv, shade = _panel_uv(np.asarray(design), points, indices)
    for f, row in zip(faces, uv):
        for i, value in zip(f.loop_indices, row):
            layer.data[i].uv = value
    mesh.update()
    _panel_image(paint, shade)


def rear_seams(part, mats, bvh):
    g = mats['grille']
    # the hatch's lower edge across the centre panel, between the lamps' inner ends at the lenses' height
    ctrl = []
    for k in range(7):
        x = -.218 + .436 * k / 6
        p, _ = K.project(bvh, (x, 0.757, -2.0), (0, 0, -1), back=0.7)
        if p is not None:
            ctrl.append(tuple(p))
    seam(part, bvh, ctrl, g, rolled=mats['paint'])


# ------------------------------------------------------------------ mirrors, wipers, handles, exhaust
def mirror(left, mats, bvh):
    """door mirror: a rounded housing wider than it is tall, its glass on the back, on an arm rising from the door's
    front corner (size and height measured on n06, n07 and n14: ~0.19 wide, 0.125 tall, its centre at 0.91)"""
    m = mats['paint']
    x0, x1 = 0.835, 1.020               # root (on the arm) -> outer tip
    yc, zc = 0.910, 0.300
    H, DF, DR = 0.125, 0.062, 0.034     # height; depth ahead of / behind the glass plane
    n, seg = 9, 16
    rows = []
    for k in range(n + 1):
        t = k / n
        prof = math.sqrt(max(0.0, 1 - ((t - 0.5) / 0.5) ** 2)) if t > 0.5 else 1.0
        prof = max(prof, 0.18)
        h = 0.5 * H * (0.94 + 0.06 * (1 - t)) * prof ** 0.55
        row = []
        for j in range(seg):
            a = 2 * math.pi * j / seg
            ca, sa = math.cos(a), math.sin(a)
            dz = (DF if ca > 0 else DR) * prof ** 0.45
            e = 2.0 if ca > 0 else 4.0          # round front, flat back
            row.append((x0 + (x1 - x0) * t, yc + h * math.copysign(abs(sa) ** (2 / 3.0), sa),
                        zc + dz * math.copysign(abs(ca) ** (2 / e), ca)))
        rows.append(row)
    p = K.Part('mirror')
    vs = p.grid(rows, m, closed=True)
    for ring, xe in ((vs[0], x0), (vs[-1], x1)):
        ctr = p.bm.verts.new(sum((v.co for v in ring), Vector()) / len(ring))
        for j in range(seg):
            f = p.bm.faces.new([ring[j], ring[(j + 1) % seg], ctr])
            f.material_index = p.slot(m)
            f.smooth = True
    bmesh.ops.recalc_face_normals(p.bm, faces=p.bm.faces)
    left.absorb(p)
    # The mirror's plate keeps a flat face. Round the corners to stay
    # inside the housing as it narrows and turn the rim into the back.
    rows = []
    for inset, z in ((0., zc), (0., zc - DR), (.002, zc - DR - .002)):
        edge = K.rounded_rect((x0 + x1) / 2 + .008, yc, (x1 - x0) * .80 - 2 * inset, H * .76 - 2 * inset,
                              .021 - inset, 5)
        rows.append([(x, y, z) for x, y in edge])
    left.grid(rows, mats['chrome'], closed=True, flip=True)
    left.face(rows[-1], mats['chrome'], smooth=False, out=(0, 0, -1))
    # the arm: it rises from the door skin below the window line (n07, n14: its foot ~5 cm under the housing) up and
    # out into the housing's inner end
    a, b = Vector((0.790, 0.790, 0.300)), Vector((0.875, 0.880, 0.300))
    d = b - a
    left.box(mats['paint'], (a + b) / 2, (d.length + 0.02, 0.036, 0.055), bevel=0.014, rot=_rot_along(d))


def wipers(part, mats, bvh):
    # Two continuous blades on the glass. Stagger the inner tips where
    # their spans overlap and bed the lower edges into the windscreen.
    for x0, x1 in ((-.50, .10), (.06, .58)):
        rows = []
        for k in range(13):
            t = k / 12
            x = K.lerp(x0, x1, t)
            z = .477 - .085 * (abs(x) / .55) ** 2.2 - (.032 * t if x0 < 0 else 0)
            row = []
            for dz, h in ((-.011, -.0015), (-.008, .014), (.008, .014), (.011, -.0015)):
                p, n = K.project(bvh, (x, 1., z + dz), (0, 1, 0), back=.5)
                row.append(p + n * h)
            rows.append(row)
        part.grid(rows, mats['trim'], closed=True, smooth=False)
        part.face(rows[0], mats['trim'], smooth=False, out=(-1, 0, 0))
        part.face(rows[-1], mats['trim'], smooth=False, out=(1, 0, 0))


def intake_bar(det, mats, bvh):
    # the mouth: one slim body-coloured bar across it, a little inside the opening, black mesh behind
    # (n07: at half the opening's height, a little inside the lip)
    # Sweep one section through both jambs. Separate boxes left the ends
    # hanging short of the walls and a line across each overlap.
    section = [(-.005, -.009), (.005, -.009), (.005, .009), (-.005, .009)]
    points = []
    for k in range(15):
        x = -.37 + .74 * k / 14
        p, _ = K.project(bvh, (x, .352, 2.0), (0, 0, 1), back=.6)
        points.append(Vector((x, .352, p.z - .022)))
    rows = []
    for i, p in enumerate(points):
        a, b = points[max(0, i - 1)], points[min(len(points) - 1, i + 1)]
        axis = _rot_along(b - a)
        if 0 < i < len(points) - 1:
            rows.append([p + axis @ Vector((0, dy, dz)) for dy, dz in section])
            continue
        # Keep the end sections (also the lower bound of the mesh with
        # the headlamps) and taper the returns into the jambs.
        sign = -1 if i == 0 else 1
        end = (b - a).length / 2 + .002
        for extra, scale in ((0., 1.), (.030, .95))[::sign]:
            x = sign * (end + extra)
            rows.append([(a + b) / 2 + axis @ Vector((x, dy * scale, dz)) for dy, dz in section])
    det.grid(rows, mats['paint'], smooth=False, closed=True)
    det.face(rows[0], mats['paint'], smooth=False, out=(-1, 0, 0))
    det.face(rows[-1], mats['paint'], smooth=False, out=(1, 0, 0))


def _rot_along(d):
    x = d.normalized()
    up = Vector((0, 1, 0))
    z = x.cross(up).normalized()
    y = z.cross(x)
    return Matrix((x, y, z)).transposed()


def sail(left, mats, bvh):
    """the black sail at the door glass's front corner (the mirror's base), filling the foot of the A-pillar"""
    d = Vector((1.0, 0.55, 0.0)).normalized()
    outline = [(0.345, 0.888), (0.300, 0.912), (0.255, 0.948), (0.232, 0.968), (0.330, 0.945), (0.440, 0.910),
               (0.530, 0.886), (0.440, 0.884)]
    pts = []
    for z, y in K.catmull(outline, 24):
        p, n = K.project(bvh, (0.75, y, z), d, back=0.6)
        if p is None:
            return
        pts.append((p, n))
    c = sum((p for p, _ in pts), Vector()) / len(pts)
    cp, cn = K.project(bvh, c, d, back=0.6)
    if cp is None:
        return
    cv = left.vert(cp + cn * 0.003)
    ring = [left.vert(p + n * 0.003) for p, n in pts]
    base = [left.vert(p - n * .0015) for p, n in pts]
    for k in range(len(ring)):
        left.face([base[k - 1], base[k], ring[k], ring[k - 1]], mats['trim'], smooth=False)
        f = left.face([ring[k], ring[(k + 1) % len(ring)], cv], mats['trim'])
        if f is not None:
            f.normal_update()
            if K.G(f.normal).dot(cn) < 0:
                f.normal_flip()


def scoop_slot(left, mats, bvh_cut):
    """the dark slot at the rear end of the side scoop, ahead of the rear wheel"""
    fr = Frame((0.88, 0.44, -0.50), (1, 0, 0), e1=(0, 0, -1))
    surface_patch(left, bvh_cut, K.rounded_rect(0.225, -0.008, 0.055, 0.105, 0.026, 5), fr, mats['grille'], lift=0.002,
                  n_rings=2)


def handle(left, mats, bvh):
    fr = Frame((0.86, 0.795, -0.54), (1, 0, 0), e1=(0, 0, -1))
    surface_patch(left, bvh, K.rounded_rect(0, 0, 0.20, 0.042, 0.02, 4), fr, mats['trim'],
                  lift=0.0015, n_rings=2, wrap=True)
    p, n = fr.hit(bvh, 0.0, 0.004)
    oriented_box(left, mats['paint'], p + n * .006, n, (0, 0, -1), (.19, .026, .028), bevel=.007)


def exhaust(mats):
    p = K.Part('exhaust')
    c = Vector((.52, .255, -2.12))
    # Preserve the fitted pipe's bounding vertices for the game's tailpipe anchor.
    p.cylinder(mats['chrome'], c, .048, .20, axis='z', seg=20, cap=False)
    _collar(p, mats, c, Vector((0, 0, -1)), [(.0479, .0996, None), (.045, .100, 'satin'), (.043, .099, 'satin'),
            (.042, .096, 'bezel'), (.042, .037, 'under')], seg=40)
    p.cylinder(mats['under'], (c.x, c.y, c.z - .04), .0425, .004, axis='z', seg=28)
    return p


def strip3d(part, bvh, pts, d, width, mat, lift=0.0015, back=0.3):
    """a shut line through game points, each dropped onto the surface along -d"""
    hits = []
    for q in pts:
        p, n = K.project(bvh, q, d, back=back)
        hits.append((p, n))
    prev = None
    for i, (p, n) in enumerate(hits):
        if p is None:
            prev = None
            continue
        a = hits[max(0, i - 1)][0] or p
        b = hits[min(len(hits) - 1, i + 1)][0] or p
        t = (b - a).normalized()
        sd = t.cross(n).normalized() * (width / 2)
        q = (part.vert(p + sd + n * lift), part.vert(p - sd + n * lift))
        if prev is not None:
            f = part.face([prev[0], q[0], q[1], prev[1]], mat)
            if f is not None and K.G(f.normal).dot(n) < 0:
                f.normal_flip()
        prev = q


def shut_lines(part, mats, bvh):
    from supra_parts import strip
    g = mats['grille']
    w = .0035
    # bonnet: its sides along the wing crests from the windscreen to the head lamps' outer ends, its front edge across
    # the nose between the lamps' inner ends (the lamps' own seals close the line)
    fr = Frame((0.0, 1.6, 0.0), (0, 1, 0), e1=(1, 0, 0))
    top = LAMP_TOP['pts']
    outer = max(top, key=lambda p: p.x)
    inner = min(top, key=lambda p: p.x)
    for s in (1, -1):
        crest = [(0.600, 0.66), (0.625, 1.00), (0.660, 1.32), (0.700, 1.58), (outer.x - .012, outer.z - .007)]
        strip(part, bvh, [(x * s, -z) for x, z in K.catmull(crest, 30, closed=False)], fr, w, g)
    front = []
    for k in range(25):
        x = inner.x * (-1 + 2 * k / 24)
        front.append(Vector((x, inner.y + 0.006, inner.z + 0.035 * (1 - (x / inner.x) ** 2))))
    strip3d(part, bvh, front, (0, 0.55, 1.0), w, g)
    # the bumper's seam from each lamp's outer end down to the wheel arch
    y = .55
    z = BD.AXLE + math.sqrt(BD.ARCH_F ** 2 - (y - BD.ARCH_Y) ** 2)
    arch, _ = K.project(bvh, (.9, y, z), (1, 0, 0), back=.3)
    for s in (1, -1):
        seam = [Vector((outer.x - .018, outer.y - .025, outer.z)), Vector((outer.x + 0.04, 0.60, outer.z - 0.05)),
                Vector((0.88, 0.57, 1.66)), arch]
        curve = [Vector((p[0] * s, p[1], p[2])) for p in K.catmull(seam, 17, closed=False)]
        strip3d(part, bvh, curve, (s, 0.3, 0.3), w, g)


# ------------------------------------------------------------------ interior (RHD)
def interior(part, mats):
    """the cabin's tub: floor, door cards, the luggage deck, the dash's slab and the tunnel's console; what stands in
    it comes from the shared kit (furnish)"""
    it, dash, pl, carpet = mats['interior'], mats['c_dash'], mats['c_plastic'], mats['c_carpet']
    # The floor turns up into the rocker. Keep both the carpet and the
    # bottom edge of the door cards inboard, then step over the wheel tubs.
    part.face([(-0.65, 0.24, -0.875), (0.65, 0.24, -0.875), (0.65, 0.24, 0.70), (-0.65, 0.24, 0.70)],
              carpet, smooth=False, out=(0, 1, 0))
    for s in (1, -1):
        edge = [(0.65, 0.24), (0.705, 0.275), (0.75, 0.55)]
        for (x, y), (x1, y1) in zip(edge, edge[1:]):
            part.face([(s * x, y, -0.875), (s * x, y, 0.70), (s * x1, y1, 0.70),
                       (s * x1, y1, -0.875)], it, smooth=False, out=(-s, 0, 0))
    part.face([(-0.70, 0.706, -1.98), (0.70, 0.706, -1.98), (0.70, 0.706, -1.02), (-0.70, 0.706, -1.02)],
              carpet, smooth=False, out=(0, 1, 0))
    part.face([(-0.70, 0.706, -1.02), (0.70, 0.706, -1.02), (0.65, 0.24, -0.875), (-0.65, 0.24, -0.875)],
              it, smooth=False, out=(0, 0, 1))
    part.face([(-0.55, 0.42, -1.95), (0.55, 0.42, -1.95), (0.55, 0.78, -1.95), (-0.55, 0.78, -1.95)],
              it, smooth=False, out=(0, 0, 1))
    # dash: a rounded slab under the windscreen, the centre stack, the tunnel's console
    part.box(dash, (0.0, 0.765, 0.43), (1.30, 0.15, 0.32), bevel=0.05, seg=2)
    part.box(pl, (0.0, 0.52, 0.30), (0.26, 0.42, 0.32), bevel=0.03, seg=1)
    part.box(pl, (0.0, 0.33, -0.15), (0.22, 0.24, 0.62), bevel=0.03, seg=1)


def furnish(mesh):
    """car_common's furniture in the tub (right-hand drive): two sport seats with the head rest in one piece, the
    two small rear seats against the deck's wall, wheel, the instruments' hood on the slab, lever and hand brake on
    the console, the mirror at the windscreen's top"""
    import car_common as CC
    for x in (-0.37, 0.37):
        CC.seat(mesh, x, 0.21, -0.50, width=0.50, length=0.50, h=0.18, back=0.55, recline=19.0, headrest='bucket',
                bolster=1.3)
    CC.bench(mesh, -0.49, 0.49, 0.21, -0.91, length=0.32, h=0.24, back=0.40, recline=26.0, places=2)
    CC.steering_wheel(mesh, (-0.37, 0.835, 0.16), tilt=24.0, R=0.185)
    CC.binnacle(mesh, -0.37, 0.838, 0.26, width=0.40, height=0.075, depth=0.20)
    CC.gear_lever(mesh, 0.0, 0.45, -0.03)
    CC.hand_brake(mesh, 0.055, 0.45, -0.40)
    CC.inside_mirror(mesh, 1.059, 0.027)


def build(body, mats, bvh, bvh_cut, count):
    left = K.Part('detailsL')
    red = K.Part('taillamps')
    lamps(left, red, mats, bvh, bvh_cut)
    mirror(left, mats, bvh)
    sail(left, mats, bvh)
    scoop_slot(left, mats, bvh_cut)
    handle(left, mats, bvh)
    det = K.Part('details')
    # The sweep starts at the housing. Reserve the chrome slot first
    # to keep the existing trim atlas and its UVs.
    det.slot(mats['chrome'])
    det.absorb(left)
    det.absorb(left, mirror=True)
    red_all = K.Part('taillights')
    red_all.absorb(red)
    red_all.absorb(red, mirror=True)
    # high-mount stop lamp: a long thin bar on the tail panel above the emblem, in a dark surround (n05, n06, n15
    # triangulated: centre height 0.89, 0.30 x 0.036 with the surround)
    fr = Frame((0.0, 0.89, -2.15), (0, 0.30, -1.0), e1=(-1, 0, 0))
    hm = K.resample(K.rounded_rect(0, 0, 0.28, 0.020, 0.010, 4), 72, closed=True)
    surface_patch(det, bvh, hm, fr, mats['lamps'], lift=0.003, n_rings=3, uvbox=CELLS['stop'])
    surround = K.resample(K.rounded_rect(0, 0, .30, .036, .018, 4), 72, closed=True)
    _seal(det, mats, bvh, fr, surround, hm, 'ruby')
    # Narrow dead spaces between cells remain dark when the stop channel is on.
    for k in range(1, 18):
        u = .28 * (k / 18 - .5)
        q = [fr.hit(bvh, u + dx, v) for dx, v in ((-.0008, -.010), (.0008, -.010), (.0008, .010), (-.0008, .010))]
        # The dividers rise from the lens between cells.
        top = [p + n * .0042 for p, n in q]
        det.face(top, mats['ruby'], smooth=False, out=fr.d)
        det.grid([[p + n * .0015 for p, n in q], top], mats['ruby'], closed=True)
    # the maker's oval badges (our own simple drawing): on the nose under the bonnet's edge (n07, n14) and on the tail
    # panel between the lamps (n05, n06, n15)
    emblem(det, mats, bvh, Frame((0.0, 0.61, 2.08), (0, 0.25, 1.0), e1=(1, 0, 0)), 0.090)
    emblem(det, mats, bvh, Frame((0.0, 0.815, -2.20), (0, 0.15, -1.0), e1=(-1, 0, 0)), 0.082)
    # plates: front on the bumper above the intake (offset to the right), rear in its recess
    # (the centre line is the shell's weld seam at the ends: the normal is taken square to the car, x dropped)
    p, n = K.project(bvh, (0.0, 0.440, 2.0), (0, 0, 1), back=0.6)
    n = Vector((0.0, n.y, n.z)).normalized()
    plate(det, mats, p + n * 0.006, n)
    p, n = K.project(bvh_cut, (0.0, 0.56, -2.1), (0, 0, -1), back=0.6)
    n = Vector((0.0, n.y, n.z)).normalized()
    plate(det, mats, p + n * 0.004, n)
    intake_bar(det, mats, bvh)
    wipers(det, mats, bvh)
    shut_lines(det, mats, bvh)
    inter = K.Part('interior')
    interior(inter, mats)
    import car_common as CC
    import hayate_kit as HK
    fur = HK.Mesh('furniture')
    furnish(fur)
    count['furniture'] = fur.tris()
    CC.build(fur, body, mats.mats)
    ex = exhaust(mats)
    count[det.name] = det.tris()
    details = det.build(body)
    for p in (red_all, inter, ex):
        count[p.name] = p.tris()
        p.build(body)
    return details

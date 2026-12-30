"""
Shared by the roadside parts. In prop_kit's game frame z runs along the road, x is outwards (negative towards
traffic), y up from the edge. The game bends them along the road and replaces materials by name. See
render/roadsideModels.ts for the metric UVs reconstructed after meshopt and structureMaterials.ts for the finishes.
"""
import math
import os
import sys

import bmesh

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'props'))

import prop_kit as K  # noqa: E402


def mats():
    return dict(
        galvanised=K.material('galvanised', '#d4d5d2', metallic=0.12, roughness=0.44),
        bare=K.material('bare', '#a8afaf', metallic=0.78, roughness=0.41),
        grating=K.material('grating', '#585c5e', metallic=0.72, roughness=0.55),
        post_white=K.material('post_white', '#e0e0db', roughness=0.48),
        reflector=K.material('reflector', '#ff9a20', roughness=0.25),
        brown=K.material('brown', '#46382f', metallic=0.3, roughness=0.6),
        brace=K.material('brace', '#46382f', metallic=0.3, roughness=0.65),     # (the same paint; a number apart, or the optimiser makes one of the two)
        pit=K.material('pit', '#050505', roughness=1.0),
        net=K.material('net', '#727775', metallic=0.45, roughness=0.6),
    )


def sheet(m, mat, rows, flip=False):
    """Bent sheet. The face points along the row advance crossed with the section advance. Roadside metal is
    double sided in the game. Share the crease vertices for curvature and spend the triangles on the folded edges."""
    bm = bmesh.new()
    prev = None
    for row in rows:
        ring = [bm.verts.new(p) for p in row]
        if prev:
            for j in range(len(ring) - 1):
                bm.faces.new((prev[j], ring[j], ring[j + 1], prev[j + 1]))
        prev = ring
    m.add(bm, mat, closed=False, flip=flip)


# ---------------------------------------------------------------------------------------------- guardrail Gr-C-4E
# Measured on the standard drawing of Aomori prefecture, VIII-0101 (道路用ガードレール標準型, June 2007), sheet 2, class C, whose lines
# are vectors: the beam 2.3 x 350 x 4330 (170 + 4000 + 160), 50 deep over all, its middle 0.600 over the ground; six bolts a joint
# in columns 200 and rows 219 apart; the post 114.3 across, its top at 0.700 under a low domed cap; 83 from the beam's front to
# the post. In the game's frame the beam's crests stand at x = -0.110.
BEAM_X = -0.110
BEAM_Y = 0.6
SHEET = 0.0023
POST_R = 0.05715
POST_X = BEAM_X + 0.083 + POST_R
ROW, COLUMN = 0.1095, 0.1
LAP = 0.0028      # (from the face of one sheet to that of the one it lies on: the sheet and its paint)


# Half the section, from the middle up: (metres behind the crest, metres over the middle). Valley land to 27 mm, the bend, a slope
# of 49 degrees, the bend, the crest's land from 79 to 133 mm, the bend and the outer slope down to the raw edge.
_TURN, _BEND = 48.8, 0.0126


def _half():
    c = math.cos(math.radians(_TURN))
    s = math.sin(math.radians(_TURN))
    valley = [(0.0477 - _BEND * (1 - math.cos(math.radians(a))), 0.0270 + _BEND * math.sin(math.radians(a))) for a in (0, _TURN / 3, _TURN * 2 / 3, _TURN)]
    inner = [(_BEND * (1 - math.cos(math.radians(a))), 0.0794 - _BEND * math.sin(math.radians(a))) for a in (_TURN, _TURN * 2 / 3, _TURN / 3, 0)]
    outer = [(_BEND * (1 - math.cos(math.radians(a))), 0.1329 + _BEND * math.sin(math.radians(a))) for a in (0, _TURN / 3, _TURN * 2 / 3, _TURN)]
    x, y = outer[-1]
    return valley + inner + outer + [(x + (0.175 - y) * s / c, 0.175)]


_HALF = _half()
W_BEAM = [(x, -y) for x, y in reversed(_HALF)] + _HALF


def beam(m, mat, stations, section=None):
    """A length of the beam: stations (z, metres its face is moved outwards). The sheet's own thickness shows at its two raw edges."""
    section = section or (lambda z: W_BEAM)
    rows = [[(BEAM_X + dx + x, BEAM_Y + y, z) for x, y in section(z)] for z, dx in stations]
    sheet(m, mat, rows)
    # (across the raw edge, square to the slope that runs out there)
    ex, ey = SHEET * math.cos(math.radians(_TURN)), SHEET * math.sin(math.radians(_TURN))
    sheet(m, mat, [[r[-1], (r[-1][0] + ex, r[-1][1] - ey, r[-1][2])] for r in rows])
    sheet(m, mat, [[(r[0][0] + ex, r[0][1] + ey, r[0][2]), r[0]] for r in rows])
    return rows


def butt(m, mat, row, forwards=True):
    """the raw end of a sheet across its section"""
    back = [(x + SHEET, y, z) for x, y, z in row]
    sheet(m, mat, [row, back] if forwards else [back, row])


def bolt(m, mat, x, y, z, r=0.014, h=0.008):
    """Galvanised coach bolt with a low domed head, facing the traffic."""
    with m.at(K.move(x, y, z) @ K.rot_z(math.pi / 2)):
        m.lathe(mat, [(r, 0), (0, h)], seg=8, caps=(False, False))


def length(m, mt, second=None, section=None):
    """Four metres of rail round the post at z = 2. `second`: other stations for the beam that begins there, with their `section`."""
    # Each beam lies straight from post to post, half a sheet before the line at the end that is on top, half a sheet behind it at the other.
    half, post = LAP / 2, 2.0
    first = beam(m, mt['galvanised'], [(z, -half * z / post) for z in (0, 1.0, post - 0.165, post + 0.165)])
    beam(m, mt['galvanised'], [(z, half * (4 - z) / post) for z in second or (post - 0.165, post + 0.165, 3.0, 4.0)], section)
    butt(m, mt['galvanised'], first[-1])
    splice(m, mt, post, lambda y: BEAM_X - half + (0 if y else 0.0477), True)
    support(m, mt, post)


def nut(m, mat, x, y, z, r=0.0139, h=0.013):
    """hexagon nut with the end of its bolt, on the side away from the traffic"""
    with m.at(K.move(x, y, z) @ K.rot_z(-math.pi / 2)):
        m.lathe(mat, [(r, 0), (r, h), (0, h + 0.003)], seg=6, caps=(False, False))


def splice(m, mt, z, face, nuts):
    """the six M16 bolts of a joint (or the four of an end plate) round the post at z: `face(y)` = x of the sheet they sit on"""
    for dz in (-COLUMN, COLUMN):
        for y in ((-ROW, ROW, 0) if nuts else (-ROW, ROW)):
            bolt(m, mt['bare'], face(y), BEAM_Y + y, z + dz, r=0.0165, h=0.008)
            if nuts:
                nut(m, mt['bare'], BEAM_X + SHEET + LAP + (0.0477 + 0.0045 if y == 0 else 0), BEAM_Y + y, z + dz)


def support(m, mt, z):
    """The post with its pressed cap, and the bracket (4.5 x 70 x 300): flat on the valley's back where the splice holds it, folded out 31 mm
    round the post. All of it painted with the beam."""
    paint = mt['galvanised']
    m.lathe(paint, [(POST_R, -0.25), (POST_R, 0.676), (POST_R + 0.002, 0.677), (POST_R + 0.002, 0.698), (POST_R - 0.004, 0.7065), (0.034, 0.7125), (0, 0.716)],
            seg=16, cx=POST_X, cz=z, caps=(False, False))
    flat = BEAM_X + 0.0477 + LAP / 2 + SHEET          # its face against the beam
    crown = POST_X - POST_R - 0.0045
    ring = [(crown + (POST_R + 0.0045) * (1 - math.cos(a)), (POST_R + 0.0045) * math.sin(a)) for a in (0, 0.26, 0.52, 0.72)]
    half = ring + [(ring[-1][0] - 0.003, 0.050), (flat + 0.008, 0.050), (flat + 0.0023, 0.0523), (flat, 0.058), (flat, 0.150)]
    path = [(x, -dz) for x, dz in reversed(half)] + half[1:]
    y0, y1 = BEAM_Y - 0.035, BEAM_Y + 0.035
    front = [(x, z + dz) for x, dz in path]
    # square to the strip at every fold, for the plate's thickness
    back = []
    for i, (x, zz) in enumerate(front):
        (xa, za), (xb, zb) = front[max(0, i - 1)], front[min(len(front) - 1, i + 1)]
        n = math.hypot(xb - xa, zb - za)
        back.append((x + 0.0045 * (zb - za) / n, zz - 0.0045 * (xb - xa) / n))
    sheet(m, paint, [[(x, y, zz) for y in (y0, y1)] for x, zz in front])
    sheet(m, paint, [[(x, y, zz) for y in (y1, y0)] for x, zz in back])
    sheet(m, paint, [[(a[0], y1, a[1]), (b[0], y1, b[1])] for a, b in zip(front, back)])
    sheet(m, paint, [[(b[0], y0, b[1]), (a[0], y0, a[1])] for a, b in zip(front, back)])
    # the M20 through the post
    nut(m, mt['bare'], POST_X + POST_R, BEAM_Y, z, r=0.0173, h=0.016)


def finish(m, sharp=38.0):
    """the object, with the flat lands' normals square to them: what mirrors in a wave runs into the bend without a kink"""
    ob = m.build(sharp=sharp)
    w = ob.modifiers.new('weighted', 'WEIGHTED_NORMAL')
    w.mode, w.weight, w.keep_sharp = 'FACE_AREA', 100, True
    return ob


# ---------------------------------------------------------------------------------------------- rockfall fence RF-7
# (heights over the wall's top; x: 0 = the posts' middle. `FENCE` in render/roadside.ts has the ropes' places too: a vitest compares)
ROPES = [0.1 + 0.3 * k for k in range(7)]
ROPE_X = 0.109      # the ropes lie against the back of the middle posts, 18 mm thick
NET_X = 0.121
LET_IN = 0.30       # as much of a post as is modelled inside the wall (it goes 850 mm down)


def h_post(m, mat, z, depth, width, flange, web, fillet):
    """A rolled H, 2.0 m high, its flanges square to the road: half its depth and width, and its two thicknesses."""
    w, d = web / 2, depth - flange
    half = [(-depth, -width), (-d, -width), (-d, -w - fillet), (-d + fillet, -w), (d - fillet, -w), (d, -w - fillet), (d, -width), (depth, -width)]
    section = half + [(x, -dz) for x, dz in reversed(half)]
    m.prism(mat, [(x, z + dz) for x, dz in section], -LET_IN, 2.0, cap0=False)


def stud(m, mat, at, r=0.0095, half=0):
    """A nut looking at the road, two or three pixels of the picture: four faces rising 5 mm to its middle, shaded as one round (a block
    with its own corners took 20 points, three quarters of a whole bay). `half`: only what lies on that side (in z) of its middle."""
    x, y, z = at
    z0, z1 = (z if half > 0 else z - r), (z if half < 0 else z + r)
    ring = [(x, y - r, z0), (x, y - r, z1), (x, y + r, z1), (x, y + r, z0)]
    bm = bmesh.new()
    top, foot = bm.verts.new((x - 0.005, y, z)), [bm.verts.new(p) for p in ring]
    for k in range(4):
        if not (half > 0 and k == 3 or half < 0 and k == 1):
            bm.faces.new((top, foot[k], foot[(k + 1) % 4]))
    m.add(bm, mat, closed=False)


def half_spacer(m, mt, z, way):
    """Half the flat bars that keep the ropes apart, on the side `way` of z: two of 980 mm, bolted over one another at the fourth rope."""
    z0, z1 = sorted((z, z + way * 0.0325))
    for x0, y0 in ((0.0955, 0.06), (0.091, 0.96)):
        x1, y1 = x0 + 0.0045, y0 + 0.98
        edge = z + way * 0.0325
        m.quad(mt['brown'], [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)])
        m.quad(mt['brown'], [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)])
        m.quad(mt['brown'], [(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)])
        m.quad(mt['brown'], [(x0, y0, edge), (x1, y0, edge), (x1, y1, edge), (x0, y1, edge)], flip=way < 0)
    for k, y in enumerate(ROPES):
        for dy in (-0.026, 0.026):
            stud(m, mt['bare'], (0.0955 if k < 3 else 0.091, y + dy, z), half=way)

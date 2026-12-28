"""
Proportions of the adult American cockroach (Periplaneta americana) in real millimetres, game frame (+x = the insect's
left, +y up, +z forward, ground y = 0, z = 0 at the front of the head seen from above).

Measured on the dorsal photo by Alex Wild (Insects Unlocked, CC0, Commons "Periplaneta americana - American cockroach
(25859665686).jpg", scaled to a 38 mm body): pronotum about 7.4 long × 9.6 wide, widest 55 % back. Head 1.9 mm ahead of it,
4.9 wide; tegmina 13 mm across, tips 29 mm behind the pronotum; mid feet ±16 mm, hind tarsi reaching 6 mm behind the
wing tips. Leg segment lengths: hind tibia 11.6, hind tarsus 9.5 (photo); the others scaled from the literature
(hind leg ≈ coxa 5.4, femur 9, tibia 11.6, tarsus 9.5 mm). Heights are estimates. See fitdata/roach/ for the revised plan view.
"""
import math

BODY_LENGTH = 38.0            # head front → wing tips
HEAD_FRONT = 0.0
WING_TIP = -38.0

# ---- pronotum: outline (projected), centre of the outline, dome
PRONOTUM = dict(front=-1.9, rear=-9.28, zc=-6.08, half_w=4.8, rear_sq=2.18, front_taper=.061,
                top=7.7, front_y=5.12, rear_y=7.55, side_drop=2.0, thick=0.22)

# ---- tegmina: projected half-width of the pair by z (mm) and the dorsal envelope
WING_BASE = -6.6
# Projected half-width after removing the small outward offset of the rim, from Wild's
# dorsal view (fitdata/roach/survey.py). The two distal ends round off separately.
WING_OUTLINE = [(-6.6, 3.14), (-8.0, 4.39), (-9.7, 5.44), (-11.1, 5.91), (-14.8, 6.395),
                (-18.4, 6.49), (-22.2, 6.25), (-26.0, 5.59), (-29.0, 4.925), (-31.9, 4.31), (-34.3, 3.65)]
WING_ROUND = WING_OUTLINE[-1][0]
# envelope: crest height and how far the sides fall at |x| = ENV_A
ENV_TOP = [(-5.0, 5.9), (-7.0, 6.3), (-9.0, 6.8), (-11.5, 7.25), (-14.0, 7.45), (-17.0, 7.5), (-22.0, 7.2), (-27.0, 6.55),
           (-31.0, 5.7), (-34.0, 4.85), (-36.5, 4.05), (-39.0, 3.3)]
ENV_DROP = [(-5.0, 2.9), (-12.0, 3.25), (-22.0, 3.3), (-30.0, 2.9), (-34.0, 2.2), (-39.0, 1.2)]
ENV_A = 7.2
ENV_P = 3.2
WING_THICK = 0.2
# how far each tegmen's inner (anal) margin crosses the midline: the left one lies over the right one
OVERLAP_LEFT = [(-6.6, .18), (-9.5, .59), (-13.1, 1.67), (-16.5, 2.12), (-22, 2.57), (-29, 2.42), (-34.3, 2.31)]
OVERLAP_RIGHT = 1.0           # the right tegmen's inner margin, under the left one

# ---- flight (players asked for wings that beat when the cockroach is thrown into the air). The tegmina turn on a
# hinge each, just behind the pronotum's rear edge (what lies before it stays under the pronotum). The hind wings are
# modelled as they lie at rest: folded like a fan under the tegmina, on the same envelope `depth` mm below it, their
# leading edge outside. In flight a hind wing swings out about its hinge and its fan opens: the game scales the bone
# across the chord by `unfold`, the leading edge (x = hinge x) staying where it is.
# The hind wings belong to the metathorax: their hinge is on the metanotum's front corner, a segment behind the
# tegmina's (it was beside it, and both pairs of wings grew out of one place behind the pronotum).
TEGMEN_HINGE = (2.2, -9.2)    # x, z (left; the right one mirrored)
HIND = dict(hinge=(4.0, -11.6), length=25.4, chord=3.6, tip_inset=2.2, depth=0.3, thick=0.05, unfold=3.6)
# the flight pose: degrees the wing swings out (about the vertical), is held up, beats up and down and feathers
# (the tegmina a little forward of straight out and held high, the hind wings behind and below them: they beat in
# step, so the hind wings' upstroke ends under the tegmina)
FLIGHT = dict(tegmen=dict(sweep=98.0, lift=32.0, beat=6.0, twist=0.0), hind=dict(sweep=76.0, lift=0.0, beat=28.0, twist=14.0))

# ---- abdomen (under the tegmina): z, half width, underside y, top y
ABDOMEN = [(-10.0, 3.9, 3.35, 6.2), (-12.5, 5.0, 3.0, 6.6), (-16.0, 5.7, 2.75, 6.75), (-20.0, 5.85, 2.7, 6.6),
           (-24.0, 5.55, 2.75, 6.2), (-27.5, 4.75, 2.9, 5.6), (-30.5, 3.6, 3.15, 4.95), (-32.6, 2.3, 3.45, 4.5),
           (-33.6, 1.2, 3.7, 4.35)]
STERNITES = [-12.4, -15.3, -18.2, -21.0, -23.8, -26.6]    # posterior edges of the visible sternites (2..7 start)

# ---- the back under the wings (players' reports: with the wings out in the air, what showed under them was a plain
# tube). The wings lie on it: its surface is the tegmina's envelope less a clearance (`off` at the midline by z),
# nearly flat across and falling `sag` mm to a sharp lateral margin at `half`; plates like roof tiles, each one's
# hind margin over the next one's front: the mesonotum (it carries the tegmina) and the metanotum (the hind
# wings), the abdomen's tergites 1–9 (8 and 9 short, mostly under 7) and the supra-anal plate (tergite 10, its
# hind margin notched), the cerci coming out from under its sides.
DORSUM = dict(
    off=[(-6.8, 0.2), (-7.2, 0.2), (-8.0, 0.26), (-9.0, 0.32), (-10.4, 0.46), (-11.6, 0.52), (-12.5, 0.52),
         (-14.3, 0.48), (-16.0, 0.47), (-35.0, 0.47)],
    half=[(-6.8, 3.2), (-7.2, 3.3), (-9.0, 3.65), (-10.4, 4.0), (-11.6, 4.45), (-12.5, 4.85), (-14.3, 5.45),
          (-16.0, 5.82), (-20.0, 5.97), (-24.0, 5.67), (-27.5, 4.87), (-30.5, 3.72), (-31.5, 3.1), (-32.6, 2.42),
          (-33.4, 1.78), (-34.0, 1.1), (-34.5, 0.8)],
    sag=[(-6.8, 0.7), (-10.4, 0.78), (-12.5, 0.95), (-14.3, 1.2), (-16.0, 1.5), (-20.0, 1.52), (-24.0, 1.38),
         (-27.5, 1.26), (-30.5, 0.96), (-32.6, 0.62), (-34.5, 0.3)],
    p=3.4,
    # what must stay free under the wings: under the folded hind wings (from their hinge back, |x| < 4.2), and
    # under the tegmina alone (ahead of the hind wings, and outside them)
    clear=0.47, clear_fore=0.16, clear_side=0.24,
    # a plate: thickness, how far its front lies under the plate before it, the step at a hind margin
    thick=0.13, tuck=0.45, step=0.3)
# hind margins at the midline (z) and how far the margin runs back at the sides (the hind corners of the rear
# tergites are drawn out; the nota's hind margins are longest in the middle: `sweep` < 0)
PLATES = [
    dict(name='meso', hind=-10.55, sweep=-0.35, step=0.2),
    dict(name='meta', hind=-14.3, sweep=-0.3, step=0.25),
    dict(name='T1', hind=-16.3, sweep=0.0), dict(name='T2', hind=-18.6, sweep=0.05),
    dict(name='T3', hind=-21.0, sweep=0.1), dict(name='T4', hind=-23.4, sweep=0.18),
    dict(name='T5', hind=-25.8, sweep=0.28), dict(name='T6', hind=-28.15, sweep=0.4),
    dict(name='T7', hind=-30.4, sweep=0.5), dict(name='T8', hind=-31.0, sweep=0.35, step=0.18),
    dict(name='T9', hind=-31.5, sweep=0.2, step=0.15),
    # the supra-anal plate: two rounded lobes either side of a notch
    dict(name='T10', hind=-34.15, sweep=-0.85, step=0.16, notch=(0.42, 0.32)),
]
NOTA_FRONT = -7.2             # the mesonotum's front, under the pronotum

# ---- thorax (under the pronotum and the wing bases): z, half width, underside y, top y
THORAX = [(-2.6, 1.3, 4.4, 5.6), (-3.6, 2.4, 3.8, 6.0), (-5.5, 3.2, 3.6, 6.3), (-8.0, 3.6, 3.5, 6.2),
          (-10.5, 3.9, 3.4, 6.3), (-12.5, 4.0, 3.35, 6.4)]

# ---- head (hypognathous, tucked under the pronotum's front): the capsule along its own axis
HEAD = dict(vertex=(0.0, 5.2, -2.6), axis=(0.0, -1.0, 0.62), length=4.9,
            # half width (x) and front / back depth along the face normal by t along the axis
            width=[(0.0, 1.6), (0.12, 2.15), (0.3, 2.45), (0.45, 2.35), (0.62, 1.95), (0.78, 1.5), (0.9, 1.2), (1.0, 0.9)],
            front=[(0.0, 0.5), (0.15, 0.9), (0.35, 1.45), (0.55, 1.45), (0.75, 1.15), (0.9, 0.75), (1.0, 0.4)],
            back=[(0.0, 1.3), (0.15, 1.6), (0.35, 1.55), (0.55, 1.2), (0.75, 0.8), (0.9, 0.5), (1.0, 0.3)])
# compound eyes (kidney shaped) on the head's upper sides: t range along the head axis, lateral position
EYE = dict(t0=0.08, t1=0.56, depth=0.357)
# Angular limits on the capsule from vertex to lower lobe, estimated from the USGS frontal view.
EYE_ANGLES = [(0, 109, 118), (.08, 93, 149), (.20, 81, 161), (.36, 78, 163),
              (.43, 76, 159), (.48, 75, 149), (.53, 75, 134), (.62, 76, 121),
              (.75, 80, 118), (.87, 86, 115), (.96, 94, 111), (1, 101, 101)]
# antenna: socket in the eye's notch (t along the head, x), length, segment count
# Okada, Cockroach antennae (doi:10.4249/scholarpedia.6842) gives ~140 segments including
# the scape and pedicel. The taper and increasing pitch are estimates from Wild's dorsal and
# anterior views (fitdata/roach/ref/list.json). The animated centreline and its length stay put.
ANTENNA = dict(t=0.33, x=1.15, length=46.0, annuli=138, scape=(1.25, 0.28), pedicel=(0.5, 0.213),
               r0=0.192, r1=0.032, pitch_ratio=3.5)
FLAG_START = ANTENNA['scape'][0] + ANTENNA['pedicel'][0]


def flag_distance(i):
    """Arc length in mm at flagellar joint i. Inverse in roach_tex._annuli."""
    a = ANTENNA
    u = math.expm1(math.log(a['pitch_ratio']) * i / a['annuli']) / (a['pitch_ratio'] - 1)
    return FLAG_START + (a['length'] - FLAG_START) * u


# maxillary palp: 5 segments (mm); labial palp: 3
MAX_PALP = [0.55, 0.5, 1.45, 1.25, 1.35]
LAB_PALP = [0.5, 0.55, 0.9]

# ---- cerci: base, direction, length, segments
# (they run out under the wings: rising as they did, a tip came through the right tegmen)
CERCUS = dict(base=(1.3, 3.95, -32.4), dir=(0.62, -0.14, -0.78), rise=0.006, length=5.2, segs=15, r=0.36)

# ---- legs (left side; right = mirror): coxa base on the thorax, coxa direction, segment lengths, neutral foot,
# the tarsus' heading on the ground, knee pole, coxa swing
# Front knee folds ahead of the pronotum's widest point. The hind knee bends
# aft and up, passing above the returning middle shin. The planted-foot paths,
# segment lengths and cycle are unchanged. Check with fitdata/roach/posture.py.
LEGS = {
    1: dict(hip=(1.4, 4.0, -3.9), coxa_dir=(0.35, -0.55, -0.6), coxa=3.7, coxa_w=(1.15, 0.6), coxa_t=0.42,
            femur=5.6, femur_r=(0.42, 0.68), tibia=5.0, tibia_r=(0.292, 0.351), tarsi=[1.85, 0.85, 0.65, 0.5, 1.05],
            tarsus_r=0.21, foot=(9.0, 1.5), heading=(0.25, 1.0), pole=(0.8, 0.30, 0.59), swing=0.42, lift=1.8,
            ankle=28, femur_spines=(9, 3), tibia_rows=3, tibia_spines=3, spine_len=(0.9, 1.25)),
    2: dict(hip=(2.0, 3.75, -8.6), coxa_dir=(0.55, -0.35, -0.76), coxa=4.3, coxa_w=(1.35, 0.7), coxa_t=0.48,
            femur=6.9, femur_r=(0.47, 0.76), tibia=7.8, tibia_r=(0.31, 0.397), tarsi=[2.4, 1.05, 0.8, 0.6, 1.15],
            tarsus_r=0.22, foot=(17.8, -20.0), heading=(0.62, -0.78), pole=(1.0, 0.26, 0.25), swing=0.42, lift=2.0,
            ankle=26, femur_spines=(4, 3), tibia_rows=4, tibia_spines=5, spine_len=(1.1, 1.6)),
    3: dict(hip=(2.3, 3.6, -12.2), coxa_dir=(0.45, -0.25, -0.86), coxa=5.3, coxa_w=(1.6, 0.75), coxa_t=0.52,
            femur=8.9, femur_r=(0.52, 0.86), tibia=11.6, tibia_r=(0.35, 0.46), tarsi=[3.9, 1.55, 1.1, 0.8, 1.75],
            tarsus_r=0.24, foot=(12.2, -38.6), heading=(0.45, -0.9), pole=(1.0, 0.445, -1.24), swing=0.4, lift=2.2,
            ankle=24, femur_spines=(4, 3), tibia_rows=4, tibia_spines=7, spine_len=(1.31, 1.98)),
}

# ---- gait: one cycle covers STRIDE mm of ground (1.6 m at game scale), the alternating tripod
STRIDE = 1.6 / (3.4 / 38.0)   # 17.88 mm
DUTY = 0.52                   # share of the cycle a foot is on the ground
FRAMES = 48                   # keyframes per cycle (frame 0 == frame FRAMES)
TRIPOD_A = ('L1', 'R2', 'L3')  # in stance from phase 0, the other tripod from phase 0.5


def interp(table, x):
    """piecewise-linear lookup in [(x, y...)] (x decreasing or increasing); returns a tuple of the y columns"""
    xs = [r[0] for r in table]
    dec = xs[0] > xs[-1]
    rows = list(reversed(table)) if dec else table
    if x <= rows[0][0]:
        return rows[0][1:]
    if x >= rows[-1][0]:
        return rows[-1][1:]
    for a, b in zip(rows[:-1], rows[1:]):
        if a[0] <= x <= b[0]:
            t = (x - a[0]) / (b[0] - a[0])
            return tuple(p + (q - p) * t for p, q in zip(a[1:], b[1:]))
    return rows[-1][1:]


def smooth_interp(table, x):
    """a Catmull-Rom curve through the table (single y column)"""
    xs = [r[0] for r in table]
    ys = [r[1] for r in table]
    if xs[0] > xs[-1]:
        xs, ys = xs[::-1], ys[::-1]
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    i = max(k for k in range(len(xs) - 1) if xs[k] <= x)
    t = (x - xs[i]) / (xs[i + 1] - xs[i])
    p0 = ys[i - 1] if i > 0 else 2 * ys[i] - ys[i + 1]
    p1, p2 = ys[i], ys[i + 1]
    p3 = ys[i + 2] if i + 2 < len(ys) else 2 * ys[i + 1] - ys[i]
    t2, t3 = t * t, t * t * t
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)


def env_y(x, z):
    """the dorsal envelope the tegmina lie on: crest height minus a superelliptic fall to the sides"""
    top = smooth_interp(ENV_TOP, z)
    drop = smooth_interp(ENV_DROP, z)
    return top - drop * (abs(x) / ENV_A) ** ENV_P


def env_slope(x, z):
    drop = smooth_interp(ENV_DROP, z)
    if x == 0:
        return 0.0
    return -math.copysign(drop * ENV_P * abs(x) ** (ENV_P - 1) / ENV_A ** ENV_P, x)


# Start the full-width part of the fan halfway out, leaving more room
# above the knees during the downstroke. The flight angles, hinge and
# fully opened chord stay the same. This taper is an estimate.
HIND_FULL_CHORD = 0.50


def hind_planform(l):
    """a folded hind wing at l (0 base .. 1 tip): how far its leading edge has come in, and its chord (mm)"""
    H = HIND
    inset = H['tip_inset'] * max(0.0, (l - 0.75) / 0.25) ** 2
    if l < HIND_FULL_CHORD:
        # (a narrow stalk at the hinge: the wing's root, then the fan's lobe)
        t = l / HIND_FULL_CHORD
        f = 0.14 + 0.86 * t * t * (3 - 2 * t)
    elif l < 0.7:
        f = 1.0
    else:
        f = math.sqrt(max(0.0, 1 - ((l - 0.7) / 0.3) ** 2))
    return inset, H['chord'] * f


def hind_across():
    """how far a folded hind wing reaches in from its leading edge's line (mm): the width of its texture"""
    return max(sum(hind_planform(k / 200)) for k in range(201)) + 0.02


def wing_apex(side):
    return (.35, WING_TIP) if side > 0 else (-.63, WING_TIP + .27)


def wing_margins(side, z):
    """Projected x (inner and outer). The seam wanders across the back and narrows near
    the shoulder. Both edges meet the rounded tip with a common tangent at the apex."""
    inner = -smooth_interp(OVERLAP_LEFT, z) if side > 0 else OVERLAP_RIGHT
    outer = side * smooth_interp(WING_OUTLINE, z)
    if z >= WING_ROUND:
        return inner, outer
    x, tip = wing_apex(side)
    u = min(1, (WING_ROUND - z) / (WING_ROUND - tip))
    return (x + (inner - x) * math.sqrt(1 - u * u),
            x + (outer - x) * math.sqrt((1 - u) * (1 + .17 * u)))

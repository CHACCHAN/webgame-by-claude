"""
A family minivan of the size that still counts as a small car in Japan: 4.69 × 1.695 × 1.85 m on a wheelbase of 2.85 m,
195/65 R 15, three rows of seats, sliding doors, dark glass from the second row on. No badge, no name.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from traffic_shape import *  # noqa: E402,F403

NAME, LENGTH = 'minivan', 4.69
PAINTS = ['#e4e4e1']
VARIANTS = [('plate0', 'plate1', 4, 0)]
FRONT, REAR, R, RIM = 1.395, -1.455, 0.318, 0.195
CABIN = dict(half=0.73, floor=0.34, roof=1.72, z0=-2.08, z1=1.44)
HEAD = [(-0.300, 0.775, 0.02), (0.060, 0.785, 0.04), (0.290, 0.840, 0.05), (0.330, 0.905, 0.02), (0.050, 0.905, 0.10), (-0.300, 0.872, 0.02)]
TAIL = [(-0.095, 0.900, 0.02), (0.075, 0.900, 0.03), (0.045, 1.480, 0.03), (-0.060, 1.480, 0.03), (-0.095, 1.300, 0.10)]
TURN = [(-0.088, 0.966, 0.004), (0.068, 0.966, 0.004), (0.064, 1.030, 0.004), (-0.088, 1.030, 0.004)]
HEADS, TAILS = [[0.640, 0.835, 2.165], [-0.640, 0.835, 2.165]], [[0.770, 1.20, -2.235], [-0.770, 1.20, -2.235]]
EXTRAS = {'glare': HEADS + TAILS, 'headlights': HEADS, 'taillights': TAILS}


def design():
    outline = [
        (2.275, 0.175, 0, 0.13, 0.12), (2.342, 0.380, 0.22, 0.17, 0.14), (2.338, 0.680, 0.34, 0.15, 0.13), (2.260, 0.890, 0.27, 0.12, 0.11), (2.050, 0.990, 0.50, 0.09, 0.10), (1.560, 1.095, 0.10, 0.06, 0.08),
        (0.780, 1.715, 0.35, 0.06, 0.065), (0.150, 1.822, 1.60, 0.035, 0.075), (-0.800, 1.850, 4, 0.030, 0.075), (-2.030, 1.812, 1.6, 0.030, 0.070), (-2.250, 1.735, 0.09, 0.040, 0.06),
        (-2.300, 1.130, 0.8, 0.045, 0.075), (-2.318, 0.780, 0.12, 0.050, 0.080), (-2.345, 0.660, 0.08, 0.070, 0.100), (-2.343, 0.400, 0.18, 0.080, 0.110), (-2.275, 0.205, 0, 0.08, 0.10),
    ]
    plan = Profile([(-2.4, 0.815), (-1.6, 0.8430, 2), (0, 0.8475, 9), (1.35, 0.8430, 1.5), (2.4, 0.785)])
    sect = Profile([(0.0, 0.11), (0.25, 0.035, 0.05), (0.390, 0.004, 0.05), (0.52, 0.0, 0.10), (0.70, 0.009, 0.25), (0.880, 0.007, 0.06), (0.935, 0.0, 0.03), (0.985, 0.008, 0.03), (1.05, 0.020, 0.06), (1.68, 0.118, 1.5), (2.1, 0.20)], soft=0.012)
    body = Body(outline, plan, sect, flares=[(FRONT, R, 0.365, 0.012, 0.10), (REAR, R, 0.365, 0.012, 0.10)])
    at, y0 = body.c.mark, 750
    sheets = {
        'side': Sheet(4, 4, 1016, 394, (-2.40, 2.40), (0.12, 1.80)),
        'over': Sheet(4, 404, 1016, 340, shares([(0.0, 270), (at[3] + 0.08, 110), (at[5] - 0.05, 160), (at[6] + 0.20, 55), (at[10] - 0.10, 240), (body.length, None)]), (-0.80, 0.80), True),
        'wheel': Sheet(4, y0, 240, 240, (-0.320, 0.320), (-0.320, 0.320)),
        **{f'plate{i}': Sheet(252, y0 + 65 * i, 124, 62, (-0.165, 0.165), (-0.0825, 0.0825)) for i in range(4)},
        **{n: Sheet(384 + 20 * i, y0, 14, 14, (0, 1), (0, 1)) for i, n in enumerate(('body', 'dark', 'rubber', 'chrome', 'mirror', 'grey', 'white'))},
    }
    d = Design(NAME, body, (1024, 1024), sheets, sill=0.190, arches=[(FRONT, R, 0.358), (REAR, R, 0.358)])
    s = lambda x, y, end='front': float(body.s_at(x, y, end))
    # ---- plastic and trim
    d.add('lip', 'over', d.face([(-1, 0.1), (1, 0.1), (1, 0.225), (0.56, 0.225, 0.04), (0.50, 0.250, 0.04), (-0.50, 0.250, 0.04), (-0.56, 0.225, 0.04), (-1, 0.225)], 'front'), 'matte')
    d.add('lip', 'side', [(2.7, 0.1), (2.7, 0.225), (1.7, 0.225), (1.7, 0.1)], 'matte')
    d.add('grille', 'over', d.face([(-0.50, 0.275, 0.03), (0.50, 0.275, 0.03), (0.47, 0.400, 0.04), (-0.47, 0.400, 0.04)], 'front'), 'matte')
    d.add('mask', 'over', d.face([(-0.400, 0.610, 0.03), (0.400, 0.610, 0.03), (0.420, 0.770, 0.015), (0.385, 0.862, 0.015), (-0.385, 0.862, 0.015), (-0.420, 0.770, 0.015)], 'front'), 'gloss')
    d.add('sill', 'side', [(1.2, 0.1), (1.2, 0.240), (-1.2, 0.240), (-1.2, 0.1)], 'matte')
    d.add('skirt', 'over', d.face([(-1, 0.1), (1, 0.1), (1, 0.300), (-1, 0.300)], 'rear'), 'matte')
    d.add('skirt', 'side', [(-2.7, 0.1), (-1.7, 0.1), (-1.7, 0.300), (-2.7, 0.300)], 'matte')
    # ---- glass
    d.add('dlo', 'side', dense(round_poly([(1.455, 1.055, 0.02), (0.800, 1.600, 0.14), (0.300, 1.672, 0.8), (-1.900, 1.655, 0.6), (-2.105, 1.590, 0.08), (-2.140, 1.075, 0.05)], 4), 0.13), 'gloss')
    d.add('screen', 'over', dense(round_poly([(-0.690, s(0.66, 1.130), 0.05), (-0.610, s(0.57, 1.690), 0.06), (0.0, s(0.0, 1.720), 3), (0.610, s(0.57, 1.690), 0.06), (0.690, s(0.66, 1.130), 0.05), (0, s(0, 1.115), 5)], 4), 0.10), 'gloss')
    d.add('rear', 'over', d.face([(-0.645, 1.110, 0.05), (0.645, 1.110, 0.05), (0.610, 1.655, 0.06), (-0.610, 1.655, 0.06)], 'rear'), 'gloss')
    # ---- lamps
    d.add_corner('head', HEAD, 'front', 'lamp'), d.add_corner('signal', [(0.070, 0.806, 0.01), (0.262, 0.852, 0.02), (0.292, 0.886, 0.01), (0.070, 0.886, 0.01)], 'front', 'lamp', BLINK)
    d.add_corner('tail', TAIL, 'rear', 'lamp'), d.add_corner('turn', TURN, 'rear', 'lamp', BLINK)
    d.add('stop', 'over', d.face([(-0.14, 1.690), (0.14, 1.690), (0.14, 1.712), (-0.14, 1.712)], 'rear'), 'lamp', BRAKE)
    for m in (1, -1):
        d.add('reflector', 'over', d.face([(m * 0.56, 0.470), (m * 0.70, 0.470), (m * 0.70, 0.498), (m * 0.56, 0.498)][::m], 'rear'), 'lamp', UNLIT)
    return d


# ---------------------------------------------------------------------------------------------------- pictures

def pictures(work):
    import traffic_scenes as S
    from traffic_kit import M, move, plain, rot_x, snapshot
    f = lambda n: os.path.join(work, n + '.png')

    def cover(m):
        # seven broad spokes with narrow windows between them
        silver, shade = plain('silver', '#9a9da2', 0.35), plain('shade', '#303236', 0.5)
        S.lip(m, silver, RIM)
        m.lathe(shade, [(0.05, -0.036), (RIM - 0.014, -0.032)], seg=64, caps=(False, False))
        S.spokes(m, silver, 7, [(0.040, 0.034, -0.012, 0.03), (0.100, 0.050, -0.006, 0.03), (0.150, 0.078, -0.004, 0.025), (0.184, 0.108, -0.006, 0.02)])
        m.lathe(silver, [(0.001, -0.002), (0.026, -0.003), (0.034, -0.008), (0.052, -0.012), (0.060, -0.03)], seg=48, caps=(False, False))
        m.lathe(shade, [(0.027, -0.0028), (0.029, -0.0020), (0.031, -0.0030)], seg=48, caps=(False, False))
        for k in range(7):
            a = 2 * math.pi * k / 7
            m.cyl(shade, (0.130 * math.cos(a), -0.02, 0.130 * math.sin(a)), (0.130 * math.cos(a), -0.0035, 0.130 * math.sin(a)), 0.010, seg=16)
    S.wheel_picture(f('wheel'), R, RIM, cover)

    c = S.Cabin(**CABIN, belt=1.045, screen=0.84, tail=-1.98, pillars=[(0.02, -0.02, 0.10), (-0.98, -1.00, 0.12)], top=0.60, back_belt=1.09)
    m = c.things
    cloth, metal, black, dash = plain('cloth', '#44434a', 0.95), plain('metal', '#777777', 0.4), plain('black', '#141416', 0.6), plain('dash', '#2c2c2f', 0.8)
    for x in (-0.37, 0.37):
        S.seat(m, cloth, metal, x, 0.32, y=0.72, w=0.52, high=0.62)
        S.seat(m, cloth, metal, x, -0.70, y=0.74, w=0.52, high=0.62)
    S.bench(m, cloth, metal, -1.62, y=0.76, w=1.24, high=0.52)
    m.loft(dash, [[(x, y, z) for z, y in ((1.48, 0.80), (1.48, 1.050), (1.34, 1.062), (1.12, 1.020), (1.08, 0.86), (1.16, 0.66))] for x in (-0.72, 0.72)])
    m.box(dash, -0.54, -0.20, 1.00, 1.110, 1.12, 1.32, bevel=0.035)
    m.box(black, -0.12, 0.12, 1.00, 1.135, 1.14, 1.17, bevel=0.01)
    S.helm(m, black, -0.37, 1.00, 0.92, tilt=32)
    m.box(black, -0.13, 0.13, 1.525, 1.590, 0.76, 0.79, bevel=0.015)
    c.shots(lambda side: f(f'cabin_{side}'))

    # a head lamp round the corner: three small projectors in a row over a strip, the indicator at the outer end
    m = M('lamp')
    black, chrome, clear, amber, milk = plain('in', '#121316', 0.35), plain('chrome', '#d9dbdf', 0.14, 1.0), plain('lens', '#23262c', 0.03, coat=1.0), plain('amber', '#cf7418', 0.3), plain('milk', '#eceded', 0.4)
    m.box(black, -0.38, 0.40, 0.66, 1.00, -0.10, -0.09)
    for x in (-0.245, -0.150, -0.055):
        with m.at(move(x, 0.836 + 0.03 * (x + 0.15), -0.005) @ rot_x(math.pi / 2)):
            m.lathe(chrome, [(0.023, -0.02), (0.026, -0.004), (0.032, 0.0), (0.035, 0.002), (0.036, -0.03)], seg=64, caps=(False, False))
            m.lathe(clear, [(0.001, 0.004), (0.010, 0.002), (0.018, -0.004), (0.023, -0.014), (0.024, -0.03)], seg=48, caps=(False, False))
    m.loft(milk, [[(x, y + dy, z) for dy, z in ((0, -0.03), (0.010, -0.03), (0.010, -0.012), (0, -0.012))] for x, y in ((-0.290, 0.783), (0.055, 0.793), (0.270, 0.846))])
    m.loft(amber, [[(x, y, z) for x, y in ((0.060, 0.808), (0.262, 0.856), (0.300, 0.892), (0.060, 0.892))] for z in (-0.08, -0.02)])
    snapshot(f('head'), [m.build(sharp=30)], (0.0, 0.840, 0), S.BACK, 0.72, 0.20, 1300, light='hall', dark=0.9)


# ---------------------------------------------------------------------------------------------------- the painter's

def paint(art):
    from traffic_paint import both, head_lamps, pane, side_windows, small_lamps, swatches, tail_lamps, trims
    d = art.d
    side, over = art.pen('side'), art.pen('over')
    side.paint(), over.paint()
    swatches(art)
    art.pen('wheel').picture(art.picture('wheel'), (R + 0.01, -R - 0.01, -R - 0.01, R + 0.01), gain=0.85)
    art.ground(0.28, 0.90)
    trims(art, ('lip', 'grille', 'sill', 'skirt'))

    # ---- the side: doors, the sliding one's rail, the fuel flap, bumpers and wings
    side.gap(bend([(1.440, 1.050, 0), (1.190, 0.960, 0.15), (1.140, 0.640, 0.8), (1.060, 0.400, 0.15), (1.010, 0.262, 0.05), (0.030, 0.262, 0.02), (0.015, 0.300, 0.05), (0.010, 1.06)]))
    side.gap(bend([(0.022, 0.262, 0), (-0.960, 0.262, 0.05), (-1.010, 0.330, 0.10), (-1.050, 0.560, 0.15), (-1.110, 0.710, 0.15), (-1.120, 1.07)]))
    side.gap([(1.455, 1.060), (0.810, 1.625), (0.300, 1.702), (-1.110, 1.700), (-1.120, 1.06)], 0.0034)
    side.gap([(-1.125, 0.985), (-2.130, 0.985)], 0.014), side.line([(-1.135, 0.980), (-2.125, 0.980)], 0.003, 0.18, k=0.7)
    side.gap(round_poly([(-1.830, 0.760, 0.03), (-1.990, 0.760, 0.03), (-1.990, 0.910, 0.03), (-1.830, 0.910, 0.03)], 4), 0.0034, True)
    side.gap(bend([(1.945, 0.785, 0), (1.840, 0.670, 0.15), (1.728, 0.450, 0)]), 0.0035), side.gap(bend([(-2.180, 0.810, 0), (-1.990, 0.720, 0.15), (-1.788, 0.450, 0)]), 0.0035)
    for z in (0.150, -0.130):
        side.shadow(rect(z - 0.105, 0.888, z + 0.105, 0.945, 0.02), 0.50, 0.004)
    # (from the second row on the glass is dark)
    for x0, x1, gain in ((2.0, -0.03, 0.09), (-0.03, -2.6, 0.045)):
        got = both(side.mask([rect(x1, 0.9, x0, 1.9)]), side.mask([d.outline_of('dlo')[0]]))
        side.lay(got, (0.011, 0.013, 0.015) if gain > 0.05 else (0.006, 0.007, 0.008), 1.0)
        side.picture(art.picture('cabin_left'), cabin_frame('left', **CABIN), clip(clip(d.outline_of('dlo')[0], 0, x0, -1), 0, x1, 1), gain=gain, a=1.0)
    side_windows(side, ['dlo'], top=1.50, posts=(
        [(1.045, 0.9), (1.085, 0.9), (1.085, 1.8), (1.045, 1.8)], [(0.065, 0.9), (-0.045, 0.9), (-0.060, 1.8), (0.050, 1.8)], [(-1.065, 0.9), (-1.175, 0.9), (-1.190, 1.8), (-1.080, 1.8)]))

    # ---- the front, the roof, the back
    s = lambda y, end='front', x=0.0: float(d.body.s_at(x, y, end))
    at, to = d.body.c.mark, art.facing('over')
    top, cowl = at[3] + 0.03, at[5] - 0.02
    bonnet = bend([(0.660, cowl, 0), (0.700, cowl - 0.10, 0.2), (0.695, (top + cowl) / 2 + 0.05), (0.600, top + 0.08, 0.15), (0.42, top + 0.01, 0.3), (0.0, top - 0.005)])
    for m in (1, -1):
        over.gap(bonnet * [m, 1])
    over.fill([(-0.71, cowl), (0.71, cowl), (0.71, at[5] + 0.04), (-0.71, at[5] + 0.04)], 0.008)
    for m in (-1, 1):
        over.gap([(m * 0.590, at[6] + 0.10), (m * 0.612, at[8]), (m * 0.605, at[10] - 0.05)], 0.010)
    for r in d.outline_of('grille'):
        for y in (0.300, 0.335, 0.370):
            over.line(d.face([(-0.485, y), (0, y), (0.485, y), (0, y + 1e-5)], 'front')[:25], 0.007, 0.030)
        over.line(r, 0.010, 0.005, closed=True)
    # (the face between the lamps: a dark panel with three bright bars)
    for r in d.outline_of('mask'):
        over.fill(r, 0.007, 1.0)
        for y, w in ((0.655, 0.375), (0.722, 0.385), (0.790, 0.385)):
            over.line(d.face([(-w, y), (0, y), (w, y), (0, y + 1e-5)], 'front')[:int(np.ceil(w / 0.04)) * 2 + 1], 0.018, 0.30, 1.0)
            over.line(d.face([(-w, y - 0.009), (0, y - 0.009), (w, y - 0.009), (0, y - 0.00899)], 'front')[:int(np.ceil(w / 0.04)) * 2 + 1], 0.005, 0.05, 1.0)
        over.line(r, 0.006, 0.003, 1.0, closed=True)
    pane(over, d.outline_of('screen')[0], art.picture('cabin_front'), cabin_frame('front', **CABIN), to, gain=0.11, rim=0.036, seal=0.010, soft=0.003)
    pane(over, d.outline_of('rear')[0], art.picture('cabin_rear'), cabin_frame('rear', **CABIN), to, gain=0.045, rim=0.032, seal=0.009, soft=0.003, glass=(0.006, 0.007, 0.008))
    gate = d.face([(-0.690, 0.690, 0.04), (0.690, 0.690, 0.04), (0.690, 1.080, 0.04), (0.640, 1.735, 0.05), (-0.640, 1.735, 0.05), (-0.690, 1.080, 0.04)], 'rear')
    over.gap(gate, closed=True)
    hollow = d.face([(-0.250, 0.775, 0.03), (0.250, 0.775, 0.03), (0.230, 1.000, 0.03), (-0.230, 1.000, 0.03)], 'rear')
    over.shadow(hollow, 0.24, 0.007), over.line(hollow, 0.004, 0.02, closed=True, k=0.25, soft=0.002)
    over.fill(d.face([(-0.330, 0.978, 0.01), (0.330, 0.978, 0.01), (0.330, 1.012, 0.01), (-0.330, 1.012, 0.01)], 'rear'), 0.30)              # a bright bar over the plate
    over.line(d.face([(-0.330, 0.976), (0, 0.976), (0.330, 0.976), (0, 0.97601)], 'rear')[:17], 0.008, 0.01)
    # ---- the lamps
    head_lamps(art, art.picture('head'), (-0.36, 0.740, 0.36, 0.940), [
        *((disc(x, 0.836 + 0.03 * (x + 0.15), 0.027, 20), a, 0.003) for x, a in ((-0.245, 1.0), (-0.150, 1.0), (-0.055, 0.5))),
        ([(-0.290, 0.783), (0.055, 0.793), (0.270, 0.846), (0.270, 0.856), (0.055, 0.803), (-0.290, 0.793)], 0.5, 0.002)])
    tail_lamps(art, (0.13, 0.004, 0.006), 0.18, [
        *((-0.082, 1.050 + 0.034 * i, 0.058 - 0.0022 * i, 1.066 + 0.034 * i, (0.26, 0.009, 0.011), 0.65, 0.003) for i in range(12)),
        (-0.030, 1.045, -0.010, 1.455, (0.45, 0.02, 0.022), 1.0, 0.008), (-0.085, 0.912, 0.062, 0.958, (0.36, 0.36, 0.37), 0.0, 0.008)], turn=((0.38, 0.12, 0.012), 1.0))
    small_lamps(art)
    small(art)


def small(art):
    from traffic_paint import number_plate
    for i, (cls, kana, n) in enumerate((('502', 'ま', '61-24'), ('501', 'に', '80-15'), ('500', 'む', '・5 08'), ('502', 'た', '33-79'))):
        number_plate(art.pen(f'plate{i}'), '朧', cls, kana, n)


# ---------------------------------------------------------------------------------------------------- the parts

def parts(k):
    from traffic_kit import M
    d, b = k.d, k.d.body
    s = lambda x, y, end='front': float(b.s_at(x, y, end))
    k.shell(rows=[(0.390, 0.52, 0.34), (0.70, 0.880, 0.34), (0.935, 0.985, 0.34), (1.30, 1.50, 0.35)])
    k.wheel(FRONT, 0.782, R, 0.195, RIM), k.wheel(REAR, 0.782, R, 0.195, RIM)
    k.housings(0.49), k.lips(), k.under(0.215, 0.49)
    k.plate(tuple(k.on('over', 0.0, s(0, 0.505), 0.012)), (0, 0, 1), 'plate0')
    k.plate(tuple(k.on('over', 0.0, s(0, 0.878, 'rear'), 0.008)), (0, 0.04, -1), 'plate0')
    foot = k.on('side', 1.230, 1.070, 0.0)
    k.glass((0.905, 1.140, 1.215), (0.205, 0.165, 0.105), (foot.x - 0.02, foot.y - 0.005, foot.z), turn=0.14)
    k.handles([(0.150, 0.915), (-0.130, 0.915)], long=0.200)
    low, high = s(0, 1.130), s(0, 1.185)
    k.wiper((0.16, low - 0.03), (-0.17, high - 0.02), (-0.52, high - 0.005)), k.wiper((0.64, low - 0.03), (0.36, high - 0.02), (0.06, high - 0.005))
    k.rod([k.on('over', 0.0, s(0, 1.095, 'rear'), 0.012), k.on('over', -0.34, s(0, 1.150, 'rear'), 0.016)], 0.012, 0.014)
    m = M('small')
    m.cyl(k.skin('matte', 'grey'), (-0.52, 0.235, -2.12), (-0.52, 0.225, -2.300), 0.024, seg=10, caps=(False, False))
    k.take(m, sharp=60)


if __name__ == '__main__':
    import traffic_kit
    traffic_kit.run(sys.modules['__main__'])

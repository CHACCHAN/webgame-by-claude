"""
A small five-door hatchback, the car most households have: 4.00 × 1.695 × 1.50 m on a wheelbase of 2.55 m, 185/65 R 15.
Nobody's in particular: no badge, no name.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from traffic_shape import *  # noqa: E402,F403

NAME, LENGTH = 'hatchback', 4.0
PAINTS = ['#a7abae']
VARIANTS = [('plate0', 'plate1', 4, 0)]
FRONT, REAR, R, RIM = 1.200, -1.350, 0.305, 0.195
CABIN = dict(half=0.71, floor=0.28, roof=1.395, z0=-1.66, z1=0.98)
HEAD = [(-0.300, 0.655, 0.03), (0.060, 0.668, 0.05), (0.230, 0.758, 0.05), (0.290, 0.830, 0.02), (0.100, 0.802, 0.20), (-0.300, 0.726, 0.03)]
SIGNAL = [(0.105, 0.716, 0.010), (0.195, 0.762, 0.015), (0.250, 0.812, 0.010), (0.125, 0.786, 0.015)]
TAIL = [(-0.215, 0.800, 0.03), (0.020, 0.772, 0.04), (0.215, 0.832, 0.03), (0.160, 0.965, 0.06), (0.020, 0.985, 0.05), (-0.110, 0.905, 0.10), (-0.215, 0.872, 0.03)]
TURN = [(0.030, 0.792, 0.006), (0.178, 0.836, 0.006), (0.158, 0.872, 0.006), (0.030, 0.845, 0.006)]
HEADS, TAILS = [[0.600, 0.707, 1.860], [-0.600, 0.707, 1.860]], [[0.735, 0.90, -1.850], [-0.735, 0.90, -1.850]]
EXTRAS = {'glare': HEADS + TAILS, 'headlights': HEADS, 'taillights': TAILS}


def design():
    outline = [
        (1.930, 0.165, 0, 0.13, 0.12), (1.995, 0.360, 0.22, 0.17, 0.14), (1.990, 0.575, 0.32, 0.15, 0.13), (1.905, 0.775, 0.27, 0.12, 0.11), (1.700, 0.872, 0.60, 0.09, 0.10), (1.080, 1.005, 0.10, 0.06, 0.08),
        (0.330, 1.418, 0.45, 0.07, 0.065), (-0.300, 1.500, 1.60, 0.035, 0.080), (-1.300, 1.452, 1.6, 0.035, 0.080), (-1.640, 1.385, 0.10, 0.050, 0.07), (-1.870, 1.020, 0.35, 0.070, 0.085),
        (-1.905, 0.880, 0.20, 0.075, 0.090), (-1.920, 0.715, 0.20, 0.075, 0.095), (-1.985, 0.595, 0.18, 0.080, 0.100), (-1.990, 0.400, 0.18, 0.085, 0.110), (-1.920, 0.205, 0, 0.09, 0.10),
    ]
    plan = Profile([(-2.05, 0.795), (-1.35, 0.8405, 1.5), (0, 0.8475, 9), (1.15, 0.8420, 1.5), (2.05, 0.790)])
    # (a shoulder over the handles, a hollow under it, the sill's edge)
    sect = Profile([(0.0, 0.11), (0.25, 0.040, 0.05), (0.375, 0.006, 0.05), (0.50, 0.001, 0.10), (0.64, 0.010, 0.25), (0.800, 0.009, 0.06), (0.872, 0.0, 0.035), (0.925, 0.007, 0.04), (0.985, 0.030, 0.06), (1.44, 0.185, 1.5), (1.8, 0.30)], soft=0.012,)
    body = Body(outline, plan, sect, rise=lambda z: 0.045 * np.clip((0.9 - np.asarray(z, float)) / 2.6, 0, 1.1), flares=[(FRONT, R, 0.355, 0.012, 0.10), (REAR, R, 0.355, 0.014, 0.12)])
    at, y0 = body.c.mark, 700
    sheets = {
        'side': Sheet(4, 4, 1016, 344, (-2.05, 2.05), (0.12, 1.47)),
        'over': Sheet(4, 354, 1016, 340, shares([(0.0, 290), (at[3] + 0.10, 120), (at[5] - 0.05, 190), (at[6] + 0.25, 60), (at[9] - 0.12, 270), (body.length, None)]), (-0.80, 0.80), True),
        'wheel': Sheet(4, y0, 240, 240, (-0.307, 0.307), (-0.307, 0.307)),
        **{f'plate{i}': Sheet(252, y0 + 65 * i, 124, 62, (-0.165, 0.165), (-0.0825, 0.0825)) for i in range(4)},
        **{n: Sheet(384 + 20 * i, y0, 14, 14, (0, 1), (0, 1)) for i, n in enumerate(('body', 'dark', 'rubber', 'chrome', 'mirror', 'grey', 'white'))},
    }
    d = Design(NAME, body, (1024, 1024), sheets, sill=0.185, arches=[(FRONT, R, 0.345), (REAR, R, 0.345)])
    s = lambda x, y, end='front': float(body.s_at(x, y, end))
    # ---- plastic: the lip, the opening in the bumper with the blind lamps beside it, the slot between the lamps, the sills, the lower rear bumper
    d.add('lip', 'over', d.face([(-1, 0.1), (1, 0.1), (1, 0.215), (0.52, 0.215, 0.04), (0.47, 0.235, 0.04), (-0.47, 0.235, 0.04), (-0.52, 0.215, 0.04), (-1, 0.215)], 'front'), 'matte')
    d.add('lip', 'side', [(2.3, 0.1), (2.3, 0.215), (1.5, 0.215), (1.5, 0.1)], 'matte')
    d.add('grille', 'over', d.face([(-0.44, 0.255, 0.03), (0.44, 0.255, 0.03), (0.395, 0.400, 0.05), (-0.395, 0.400, 0.05)], 'front'), 'matte')
    d.add('slot', 'over', d.face([(-0.385, 0.652, 0.012), (0.385, 0.652, 0.012), (0.385, 0.712, 0.012), (-0.385, 0.712, 0.012)], 'front'), 'gloss')
    for m in (1, -1):
        d.add('blind', 'over', d.face([(m * 0.54, 0.285, 0.03), (m * 0.70, 0.300, 0.03), (m * 0.70, 0.425, 0.04), (m * 0.60, 0.400, 0.04)][::m], 'front'), 'matte')
    d.add('sill', 'side', [(1.0, 0.1), (1.0, 0.232), (-1.1, 0.232), (-1.1, 0.1)], 'matte')
    d.add('skirt', 'over', d.face([(-1, 0.1), (1, 0.1), (1, 0.300), (0.62, 0.300, 0.05), (0.56, 0.375, 0.05), (-0.56, 0.375, 0.05), (-0.62, 0.300, 0.05), (-1, 0.300)], 'rear'), 'matte')
    d.add('skirt', 'side', [(-2.3, 0.1), (-1.6, 0.1), (-1.6, 0.300), (-2.3, 0.300)], 'matte')
    # ---- glass
    d.add('dlo', 'side', dense(round_poly([(0.985, 0.985, 0.02), (0.330, 1.348, 0.18), (-0.150, 1.410, 0.8), (-0.980, 1.372, 0.6), (-1.250, 1.270, 0.12), (-1.350, 1.120, 0.05), (-1.120, 1.052, 0.35), (-0.40, 1.010, 3)], 4), 0.12), 'gloss')
    d.add('screen', 'over', dense(round_poly([(-0.690, s(0.66, 1.030), 0.05), (-0.565, s(0.53, 1.408), 0.06), (0.0, s(0.0, 1.438), 3), (0.565, s(0.53, 1.408), 0.06), (0.690, s(0.66, 1.030), 0.05), (0, s(0, 1.022), 5)], 4), 0.10), 'gloss')
    d.add('rear', 'over', d.face([(-0.590, 1.035, 0.06), (0.590, 1.035, 0.06), (0.500, 1.318, 0.06), (-0.500, 1.318, 0.06)], 'rear'), 'gloss')
    # ---- lamps
    d.add_corner('head', HEAD, 'front', 'lamp'), d.add_corner('signal', SIGNAL, 'front', 'lamp', BLINK)
    d.add_corner('tail', TAIL, 'rear', 'lamp'), d.add_corner('turn', TURN, 'rear', 'lamp', BLINK)
    d.add('stop', 'over', d.face([(-0.12, 1.338), (0.12, 1.338), (0.12, 1.355), (-0.12, 1.355)], 'rear'), 'lamp', BRAKE)
    d.add('blinker', 'side', rect(0.985, 0.795, 1.055, 0.818, 0.010), 'lamp', BLINK)
    for m in (1, -1):
        d.add('reflector', 'over', d.face([(m * 0.60, 0.395), (m * 0.72, 0.395), (m * 0.72, 0.422), (m * 0.60, 0.422)][::m], 'rear'), 'lamp', UNLIT)
    return d


# ---------------------------------------------------------------------------------------------------- pictures

def pictures(work):
    import traffic_scenes as S
    from traffic_kit import M, move, plain, rot_x, snapshot
    f = lambda n: os.path.join(work, n + '.png')

    def cover(m):
        # five pairs of spokes
        silver, shade = plain('silver', '#a6a9ad', 0.35), plain('shade', '#3c3e41', 0.5)
        S.lip(m, silver, RIM)
        m.lathe(shade, [(0.05, -0.040), (RIM - 0.014, -0.034)], seg=64, caps=(False, False))
        S.spokes(m, silver, 5, [(0.045, 0.030, -0.012, 0.03), (0.110, 0.027, -0.006, 0.03), (0.165, 0.030, -0.004, 0.025), (0.184, 0.040, -0.006, 0.02)], pair=0.34)
        m.lathe(silver, [(0.001, -0.002), (0.026, -0.003), (0.034, -0.008), (0.060, -0.012), (0.066, -0.03)], seg=48, caps=(False, False))
        m.lathe(shade, [(0.027, -0.0028), (0.029, -0.0020), (0.031, -0.0030)], seg=48, caps=(False, False))
        S.ring_of(m, shade, 5, 0.050, 0.0075, -0.03, -0.0085)
    S.wheel_picture(f('wheel'), R, RIM, cover)

    c = S.Cabin(**CABIN, belt=0.99, screen=0.36, tail=-1.42, pillars=[(-0.03, -0.09, 0.10), (-1.02, -1.08, 0.11)], top=0.53, back_belt=1.03)
    m = c.things
    cloth, metal, black, dash = plain('cloth', '#3a3b40', 0.95), plain('metal', '#777777', 0.4), plain('black', '#141416', 0.6), plain('dash', '#2c2c2f', 0.8)
    for x in (-0.35, 0.35):
        S.seat(m, cloth, metal, x, 0.06, y=0.53, high=0.60)
    S.bench(m, cloth, metal, -0.86, y=0.55, w=1.22, high=0.54)
    m.loft(dash, [[(x, y, z) for z, y in ((1.02, 0.72), (1.02, 0.985), (0.90, 0.995), (0.76, 0.950), (0.74, 0.80), (0.82, 0.62))] for x in (-0.70, 0.70)])
    m.box(dash, -0.52, -0.18, 0.93, 1.030, 0.76, 0.94, bevel=0.035)
    m.box(black, -0.11, 0.11, 0.93, 1.045, 0.79, 0.82, bevel=0.01)
    S.helm(m, black, -0.35, 0.88, 0.60)
    m.box(black, -0.12, 0.12, 1.285, 1.345, 0.30, 0.33, bevel=0.015)
    c.shots(lambda side: f(f'cabin_{side}'))

    # a head lamp round the corner: a projector and a bowl beside it, the indicator at the outer end, a strip along the lower edge
    m = M('lamp')
    black, chrome, clear, amber, milk = plain('in', '#141518', 0.35), plain('chrome', '#d9dbdf', 0.14, 1.0), plain('lens', '#23262c', 0.03, coat=1.0), plain('amber', '#cf7418', 0.3), plain('milk', '#eceded', 0.4)
    m.box(black, -0.38, 0.40, 0.58, 0.92, -0.10, -0.09)
    for x, y, r in ((-0.205, 0.702, 0.040), (-0.075, 0.722, 0.040)):
        with m.at(move(x, y, -0.005) @ rot_x(math.pi / 2)):
            if x < -0.15:
                m.lathe(chrome, [(0.028, -0.02), (0.032, -0.004), (r, 0.0), (r + 0.003, 0.002), (r + 0.004, -0.03)], seg=64, caps=(False, False))
                m.lathe(clear, [(0.001, 0.004), (0.012, 0.002), (0.021, -0.004), (0.028, -0.016), (0.029, -0.03)], seg=48, caps=(False, False))
            else:
                m.lathe(chrome, [(0.006, -0.050), (0.020, -0.040), (0.032, -0.022), (r, 0.0), (r + 0.003, 0.002), (r + 0.004, -0.03)], seg=64, caps=(False, False))
                m.lathe(milk, [(0.001, -0.028), (0.005, -0.030), (0.006, -0.055)], seg=24, caps=(False, False))
    m.loft(milk, [[(x, y + dy, z) for dy, z in ((0, -0.03), (0.010, -0.03), (0.010, -0.012), (0, -0.012))] for x, y in ((-0.285, 0.663), (0.050, 0.680), (0.150, 0.722))])
    m.loft(amber, [[(x, y, z) for x, y, _ in SIGNAL] for z in (-0.08, -0.04)])
    snapshot(f('head'), [m.build(sharp=30)], (0.0, 0.745, 0), S.BACK, 0.72, 0.24, 1300, light='hall', dark=0.9)


# ---------------------------------------------------------------------------------------------------- the painter's

def paint(art):
    from traffic_paint import head_lamps, pane, side_windows, small_lamps, swatches, tail_lamps, trims
    d = art.d
    side, over = art.pen('side'), art.pen('over')
    side.paint(), over.paint()
    swatches(art)
    art.pen('wheel').picture(art.picture('wheel'), (R + 0.01, -R - 0.01, -R - 0.01, R + 0.01), gain=0.85)
    art.ground(0.28, 0.85)
    trims(art, ('lip', 'grille', 'blind', 'sill', 'skirt'))

    # ---- the side: doors, the fuel flap, bumpers and wings
    side.gap(bend([(1.040, 0.960, 0), (1.005, 0.900, 0.10), (0.985, 0.620, 0.6), (0.900, 0.360, 0.12), (0.855, 0.250, 0.05), (-0.020, 0.250, 0.02), (-0.045, 0.290, 0.05), (-0.055, 0.620, 1.5), (-0.040, 1.02)]))
    side.gap(bend([(-0.030, 0.250, 0), (-0.900, 0.250, 0.05), (-0.960, 0.330, 0.10), (-1.020, 0.560, 0.15), (-1.110, 0.690, 0.15), (-1.140, 0.860, 0.3), (-1.120, 1.03)]))
    side.gap([(1.040, 0.960), (0.985, 1.012), (0.340, 1.375), (-0.150, 1.440), (-1.085, 1.402), (-1.200, 1.300), (-1.130, 1.02)], 0.0034)
    side.gap(round_poly([(-1.345, 0.800, 0.03), (-1.500, 0.800, 0.03), (-1.500, 0.945, 0.03), (-1.345, 0.945, 0.03)], 4), 0.0034, True)
    side.gap(bend([(1.660, 0.690, 0), (1.585, 0.600, 0.12), (1.513, 0.450, 0)]), 0.0035), side.gap(bend([(-1.790, 0.765, 0), (-1.705, 0.690, 0.10), (-1.663, 0.450, 0)]), 0.0035)
    for z in (0.075, -0.935):
        side.shadow(rect(z - 0.095, 0.835, z + 0.095, 0.892, 0.02), 0.50, 0.004)
    side_windows(side, ['dlo'], art.picture('cabin_left'), cabin_frame('left', **CABIN), top=1.29, posts=(
        [(0.720, 0.9), (0.745, 0.9), (0.745, 1.5), (0.720, 1.5)], [(0.010, 0.9), (-0.095, 0.9), (-0.120, 1.5), (-0.030, 1.5)], [(-1.055, 0.9), (-1.150, 0.9), (-1.250, 1.5), (-1.165, 1.5)]))

    # ---- the front, the roof, the back
    s = lambda y, end='front', x=0.0: float(d.body.s_at(x, y, end))
    at, to = d.body.c.mark, art.facing('over')
    top, cowl = at[3] + 0.02, at[5] - 0.02
    bonnet = bend([(0.645, cowl, 0), (0.690, cowl - 0.12, 0.2), (0.690, (top + cowl) / 2 + 0.05), (0.600, top + 0.09, 0.15), (0.42, top + 0.01, 0.3), (0.0, top - 0.01)])
    for m in (1, -1):
        over.gap(bonnet * [m, 1])
        over.shade(over.mask(over.ribbon([(m * 0.40, top + 0.12), (m * 0.52, cowl - 0.05)], 0.030), 0.012), 0.07)                # a fold in the bonnet
    over.fill([(-0.70, cowl), (0.70, cowl), (0.70, at[5] + 0.04), (-0.70, at[5] + 0.04)], 0.008)
    for m in (-1, 1):
        over.gap([(m * 0.530, at[6] + 0.10), (m * 0.548, at[8]), (m * 0.540, at[9] - 0.04)], 0.009)
    over.fill(d.face([(-0.560, 1.366, 0.003), (0.560, 1.366, 0.003), (0.560, 1.373, 0.003), (-0.560, 1.373, 0.003)], 'rear'), 0.004, k=0.8)         # the spoiler's edge
    for r in d.outline_of('grille'):
        for y in (0.285, 0.320, 0.355):
            over.line(d.face([(-0.425, y), (0, y), (0.425, y), (0, y + 1e-5)], 'front')[:22], 0.007, 0.030)
        over.line(r, 0.010, 0.005, closed=True)
    for r in d.outline_of('blind'):
        over.fill(r, 0.018), over.line(r, 0.008, 0.005, closed=True)
    for r in d.outline_of('slot'):
        over.fill(r, 0.006, 1.0), over.line(d.face([(-0.375, 0.682), (0, 0.682), (0.375, 0.682), (0, 0.68201)], 'front')[:19], 0.012, 0.14, 1.0), over.line(r, 0.005, 0.003, 1.0, closed=True)
    pane(over, d.outline_of('screen')[0], art.picture('cabin_front'), cabin_frame('front', **CABIN), to, gain=0.11, rim=0.034, seal=0.010, soft=0.003)
    pane(over, d.outline_of('rear')[0], art.picture('cabin_rear'), cabin_frame('rear', **CABIN), to, gain=0.07, rim=0.032, seal=0.009, soft=0.003)
    gate = d.face([(-0.625, 0.640, 0.05), (0.625, 0.640, 0.05), (0.635, 1.015, 0.04), (0.560, 1.380, 0.05), (-0.560, 1.380, 0.05), (-0.635, 1.015, 0.04)], 'rear')
    over.gap(gate, closed=True)
    hollow = d.face([(-0.245, 0.690, 0.03), (0.245, 0.690, 0.03), (0.225, 0.910, 0.03), (-0.225, 0.910, 0.03)], 'rear')
    over.shadow(hollow, 0.24, 0.007), over.line(hollow, 0.004, 0.02, closed=True, k=0.25, soft=0.002)
    over.fill(d.face([(-0.205, 0.888, 0.01), (0.205, 0.888, 0.01), (0.205, 0.918, 0.01), (-0.205, 0.918, 0.01)], 'rear'), 0.012)
    # ---- the lamps
    head_lamps(art, art.picture('head'), (-0.36, 0.625, 0.36, 0.865), [
        (disc(-0.205, 0.702, 0.034, 20), 1.0, 0.004), (disc(-0.075, 0.722, 0.036, 20), 0.35, 0.004), ([(-0.285, 0.663), (0.050, 0.680), (0.150, 0.722), (0.150, 0.732), (0.050, 0.690), (-0.285, 0.673)], 0.5, 0.002)])
    tail_lamps(art, (0.15, 0.005, 0.007), 0.35, [
        *((-0.200, 0.886 + 0.020 * i, 0.190, 0.896 + 0.020 * i, (0.30, 0.010, 0.012), 0.9, 0.003) for i in range(5)),
        (-0.060, 0.800, 0.020, 0.872, (0.36, 0.015, 0.018), 1.0, 0.02, 0.004), (-0.195, 0.808, -0.075, 0.862, (0.34, 0.34, 0.35), 0.0, 0.02)], turn=((0.40, 0.13, 0.012), 1.0))
    small_lamps(art)
    small(art)


def small(art):
    from traffic_paint import number_plate
    for i, (cls, kana, n) in enumerate((('501', 'さ', '48-15'), ('502', 'ね', '・3 27'), ('500', 'ほ', '91-06'), ('501', 'も', '20-73'))):
        number_plate(art.pen(f'plate{i}'), '朧', cls, kana, n)


# ---------------------------------------------------------------------------------------------------- the parts

def parts(k):
    from traffic_kit import M, rounded
    d, b = k.d, k.d.body
    s = lambda x, y, end='front': float(b.s_at(x, y, end))
    k.shell(rows=[(0.375, 0.50, 0.34), (0.64, 0.80, 0.34), (0.872, 0.985, 0.34), (1.10, 1.28, 0.35)])
    k.wheel(FRONT, 0.785, R, 0.185, RIM), k.wheel(REAR, 0.785, R, 0.185, RIM)
    k.housings(0.50), k.lips(), k.under(0.210, 0.50)
    k.plate(tuple(k.on('over', 0.0, s(0, 0.490), 0.012)), (0, 0, 1), 'plate0')
    k.plate(tuple(k.on('over', 0.0, s(0, 0.795, 'rear'), 0.008)), (0, 0.08, -1), 'plate0')
    foot = k.on('side', 0.830, 1.000, 0.0)
    k.glass((0.885, 1.050, 0.800), (0.200, 0.130, 0.100), (foot.x - 0.02, foot.y - 0.005, foot.z), turn=0.14)
    k.handles([(0.075, 0.862), (-0.935, 0.868)])
    low, high = s(0, 1.035), s(0, 1.080)
    k.wiper((0.10, low - 0.03), (-0.19, high - 0.02), (-0.50, high - 0.005)), k.wiper((0.60, low - 0.03), (0.32, high - 0.02), (0.02, high - 0.005))
    k.rod([k.on('over', 0.0, s(0, 1.030, 'rear'), 0.012), k.on('over', -0.32, s(0, 1.075, 'rear'), 0.016)], 0.012, 0.014)
    # the exhaust, the aerial
    m = M('small')
    m.cyl(k.skin('matte', 'grey'), (-0.48, 0.225, -1.80), (-0.48, 0.215, -1.955), 0.022, seg=10, caps=(False, False))
    p = k.on('over', 0.0, float(np.interp(1.12, -b.c.p[:, 0], b.c.s)), 0.0)
    m.loft(k.skin('paint', 'body'), [[(x * w, p.y + h, p.z + z * t + c) for x, z in rounded(1, 1, 0.5, 2)] for w, t, h, c in ((0.07, 0.16, -0.004, 0), (0.05, 0.13, 0.012, -0.012), (0.012, 0.05, 0.045, -0.045))], cap0=False)
    k.take(m, sharp=60)


if __name__ == '__main__':
    import traffic_kit
    traffic_kit.run(sys.modules['__main__'])

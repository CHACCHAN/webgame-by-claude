"""
A kei van, the box every trade in Japan drives: 3.395 × 1.475 m (what a kei car may measure) and 1.89 m high on a
wheelbase of 2.45 m, 145/80 R 12 on plain steel wheels; bumpers and mirrors of grey plastic, a sliding door on either side,
parcels behind the seats. Some have a firm's name on the front doors (朧電設, はなの木: invented).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from traffic_shape import *  # noqa: E402,F403

NAME, LENGTH = 'keivan', 3.395
PAINTS = ['#dfe1df']
VARIANTS = [('plate0', 'plate1', 4, 0), ('door0', 'door1', 4, 0)]
FRONT, REAR, R, RIM = 1.2275, -1.2225, 0.268, 0.165
CABIN = dict(half=0.64, floor=0.52, roof=1.76, z0=-1.56, z1=1.22)
HEAD = [(-0.27, 0.700, 0.04), (0.02, 0.715, 0.05), (0.13, 0.790, 0.04), (0.105, 0.915, 0.04), (-0.10, 0.928, 0.10), (-0.27, 0.865, 0.03)]
SIGNAL = [(0.004, 0.745, 0.02), (0.108, 0.798, 0.02), (0.090, 0.893, 0.02), (0.004, 0.893, 0.02)]
TAIL = [(-0.085, 0.640, 0.015), (0.050, 0.640, 0.015), (0.045, 1.030, 0.015), (-0.085, 1.030, 0.015)]
TURN = [(-0.079, 0.745, 0.004), (0.046, 0.745, 0.004), (0.045, 0.838, 0.004), (-0.079, 0.838, 0.004)]
HEADS, TAILS = [[0.545, 0.812, 1.63], [-0.545, 0.812, 1.63]], [[0.69, 0.93, -1.665], [-0.69, 0.93, -1.665]]
EXTRAS = {'glare': HEADS + TAILS, 'headlights': HEADS, 'taillights': TAILS}
# the windows of the side: the front door's, the sliding door's, the one behind it
PANES = [
    [(1.165, 1.030, 0.02), (0.790, 1.560, 0.07), (0.700, 1.620, 0.06), (-0.030, 1.635, 0.03), (-0.030, 1.005, 0.03), (0.72, 1.005, 0.4)],
    [(-0.150, 1.005, 0.03), (-0.150, 1.635, 0.03), (-0.850, 1.635, 0.04), (-0.850, 1.005, 0.04)],
    [(-0.985, 1.045, 0.04), (-0.985, 1.632, 0.04), (-1.490, 1.615, 0.05), (-1.520, 1.045, 0.05)],
]


def design():
    outline = [
        (1.600, 0.215, 0, 0.06, 0.08), (1.690, 0.380, 0.20, 0.08, 0.10), (1.692, 0.620, 0.6, 0.08, 0.10), (1.660, 0.800, 0.35, 0.075, 0.10), (1.590, 0.945, 0.16, 0.07, 0.09), (1.335, 1.062, 0.12, 0.055, 0.07),
        (0.790, 1.785, 0.20, 0.05, 0.06), (0.480, 1.868, 1.2, 0.030, 0.07), (-1.00, 1.888, 6, 0.028, 0.07), (-1.560, 1.858, 0.12, 0.028, 0.06), (-1.640, 1.640, 0.4, 0.025, 0.045),
        (-1.662, 1.060, 1.5, 0.025, 0.045), (-1.668, 0.625, 0.05, 0.025, 0.045), (-1.700, 0.580, 0.05, 0.028, 0.050), (-1.694, 0.330, 0.10, 0.03, 0.06), (-1.620, 0.225, 0, 0.03, 0.06),
    ]
    plan = Profile([(-1.75, 0.722), (-1.3, 0.7365, 2), (0, 0.7375, 9), (1.2, 0.7345, 1.5), (1.75, 0.700)])
    # (a pressed line under the windows, a shallow one at the height of the bumpers)
    sect = Profile([(0.0, 0.05), (0.26, 0.012, 0.05), (0.40, 0.0, 0.10), (0.565, 0.0, 0.03), (0.590, 0.004, 0.03), (0.880, 0.002, 0.10), (0.930, 0.0, 0.03), (0.962, 0.007, 0.03), (1.02, 0.012, 0.10), (1.64, 0.062, 1.5), (2.0, 0.115)], soft=0.012)
    body = Body(outline, plan, sect, flares=[(FRONT, R, 0.315, 0.008, 0.06), (REAR, R, 0.315, 0.006, 0.06)])
    at, y0 = body.c.mark, 758
    sheets = {
        'side': Sheet(4, 4, 800, 400, (-1.72, 1.72), (0.18, 1.90)),
        'over': Sheet(4, 410, 1016, 340, shares([(0.0, 270), (at[5] + 0.05, 150), (at[6] - 0.03, 60), (at[9] - 0.05, 235), (body.length, None)]), (-0.74, 0.74), True),
        'wheel': Sheet(4, y0, 240, 240, (-0.270, 0.270), (-0.270, 0.270)),
        **{f'plate{i}': Sheet(252, y0 + 65 * i, 124, 62, (-0.165, 0.165), (-0.0825, 0.0825)) for i in range(4)},
        **{f'door{i}': Sheet(384, y0 + 65 * i, 200, 60, (-0.36, 0.36), (-0.108, 0.108)) for i in range(4)},
        **{n: Sheet(600 + 20 * i, y0, 14, 14, (0, 1), (0, 1)) for i, n in enumerate(('body', 'dark', 'rubber', 'chrome', 'mirror', 'grey', 'white', 'plastic'))},
    }
    d = Design(NAME, body, (1024, 1024), sheets, sill=0.235, arches=[(FRONT, R, 0.305), (REAR, R, 0.305)])
    s = lambda x, y, end='front': float(body.s_at(x, y, end))
    # ---- plastic: the front bumper's lower half, the whole of the rear one
    d.add('lip', 'over', d.face([(-1, 0.1), (1, 0.1), (1, 0.300), (0.60, 0.300, 0.05), (0.55, 0.405, 0.04), (-0.55, 0.405, 0.04), (-0.60, 0.300, 0.05), (-1, 0.300)], 'front'), 'matte')
    d.add('lip', 'side', [(2.0, 0.1), (2.0, 0.300), (1.3, 0.300), (1.3, 0.1)], 'matte')
    d.add('skirt', 'over', d.face([(-1, 0.1), (1, 0.1), (1, 0.606), (-1, 0.606)], 'rear'), 'matte')
    d.add('skirt', 'side', [(-2.0, 0.1), (-1.3, 0.1), (-1.3, 0.606), (-2.0, 0.606)], 'matte')
    d.add('slot', 'over', d.face([(-0.335, 0.742, 0.012), (0.335, 0.742, 0.012), (0.335, 0.785, 0.012), (-0.335, 0.785, 0.012)], 'front'), 'matte')
    d.add('cowl', 'over', dense(round_poly([(-0.625, at[5] - 0.015, 0.02), (0.625, at[5] - 0.015, 0.02), (0.615, s(0.61, 1.118), 0.02), (0, s(0, 1.105), 5), (-0.615, s(0.61, 1.118), 0.02)], 4), 0.10), 'matte')
    # ---- glass
    for i, p in enumerate(PANES):
        d.add(f'pane{i}', 'side', dense(round_poly(p, 4), 0.14), 'gloss')
    d.add('screen', 'over', dense(round_poly([(-0.625, s(0.61, 1.120), 0.05), (-0.565, s(0.55, 1.735), 0.06), (0.0, s(0.0, 1.755), 3), (0.565, s(0.55, 1.735), 0.06), (0.625, s(0.61, 1.120), 0.05), (0, s(0, 1.107), 5)], 4), 0.10), 'gloss')
    d.add('rear', 'over', d.face([(-0.555, 1.085, 0.05), (0.555, 1.085, 0.05), (0.520, 1.640, 0.06), (-0.520, 1.640, 0.06)], 'rear'), 'gloss')
    # ---- lamps
    d.add_corner('head', HEAD, 'front', 'lamp'), d.add_corner('signal', SIGNAL, 'front', 'lamp', BLINK)
    d.add_corner('tail', TAIL, 'rear', 'lamp'), d.add_corner('turn', TURN, 'rear', 'lamp', BLINK)
    d.add('stop', 'over', d.face([(-0.085, 1.700), (0.085, 1.700), (0.085, 1.722), (-0.085, 1.722)], 'rear'), 'lamp', BRAKE)
    d.add('blinker', 'side', rect(0.945, 0.838, 1.005, 0.862, 0.010), 'lamp', BLINK)
    for m in (1, -1):
        d.add('reflector', 'over', d.face([(m * 0.53, 0.400), (m * 0.625, 0.400), (m * 0.625, 0.428), (m * 0.53, 0.428)][::m], 'rear'), 'lamp', UNLIT)
    d.letter('door0', (0.120, 0.640, 0.840, 0.856))
    return d


# ---------------------------------------------------------------------------------------------------- pictures

def pictures(work):
    import traffic_scenes as S
    from traffic_kit import M, move, plain, rot_x, snapshot
    f = lambda n: os.path.join(work, n + '.png')

    def plate(m):
        # a pressed steel wheel: a dished plate with eight holes, a black cap over the hub, four nuts
        steel, shade, black = plain('steel', '#a4a7aa', 0.5), plain('shade', '#6d7073', 0.6), plain('black', '#19191a', 0.6)
        S.lip(m, steel, RIM, deep=0.05, wide=0.008)
        m.lathe(steel, [(RIM - 0.010, -0.050), (0.150, -0.052), (0.138, -0.038), (0.098, -0.022), (0.088, -0.026), (0.052, -0.026), (0.046, -0.020), (0.001, -0.020)], seg=96, caps=(False, False))
        for k in range(8):
            a = 2 * math.pi * (k + 0.5) / 8
            with m.at(move(0.1195 * math.cos(a), 0, 0.1195 * math.sin(a))):
                m.lathe(black, [(0.001, -0.0235), (0.0135, -0.0235), (0.0145, -0.030)], seg=20, caps=(False, False))
                m.lathe(shade, [(0.0135, -0.0260), (0.0145, -0.0225), (0.0175, -0.0300)], seg=20, caps=(False, False))
        m.lathe(black, [(0.001, 0.004), (0.022, 0.003), (0.030, -0.004), (0.033, -0.026)], seg=40, caps=(False, False))
        S.ring_of(m, shade, 4, 0.050, 0.0085, -0.028, -0.012)
    S.wheel_picture(f('wheel'), R, RIM, plate)

    c = S.Cabin(**CABIN, belt=1.00, screen=0.80, tail=-1.50, pillars=[(-0.09, -0.09, 0.10), (-0.92, -0.92, 0.12)], top=0.58, back_belt=1.08, trim='#55565a')
    m = c.things
    cloth, metal, black, dash, steel = plain('cloth', '#3c3e44', 0.95), plain('metal', '#777777', 0.4), plain('black', '#141416', 0.6), plain('dash', '#2d2d30', 0.8), plain('bars', '#8b8d90', 0.5)
    for x in (-0.33, 0.33):
        S.seat(m, cloth, metal, x, 0.22, y=0.86, w=0.47, high=0.56, lean=14)
    m.loft(dash, [[(x, y, z) for z, y in ((1.22, 0.75), (1.22, 1.040), (1.10, 1.050), (0.98, 1.020), (0.95, 0.86), (1.02, 0.66))] for x in (-0.63, 0.63)])
    m.box(dash, -0.50, -0.17, 1.00, 1.115, 0.97, 1.10, bevel=0.03)
    m.box(black, -0.09, 0.09, 1.02, 1.13, 0.98, 1.01, bevel=0.01)
    S.helm(m, black, -0.33, 1.05, 0.80, r=0.18, tilt=38)
    m.box(black, -0.11, 0.11, 1.56, 1.62, 0.72, 0.75, bevel=0.015)
    # parcels: a load that fills half of the space, brown board with tape round it
    m.box(steel, -0.60, 0.60, 1.18, 1.20, 0.13, 0.15)
    board = [plain(f'board{i}', k, 0.9) for i, k in enumerate(('#a37f55', '#8f6d47', '#b08d62', '#d9d6cf'))]
    tape = plain('tape', '#c9b48c', 0.4)
    for i, (x, z, w, l, y, h) in enumerate(((-0.40, -0.10, 0.42, 0.36, 0.62, 0.40), (0.08, -0.12, 0.46, 0.40, 0.62, 0.52), (0.46, -0.16, 0.28, 0.44, 0.62, 0.62), (-0.36, -0.55, 0.50, 0.46, 0.62, 0.66), (0.16, -0.60, 0.44, 0.44, 0.62, 0.46), (0.45, -0.66, 0.24, 0.40, 0.62, 0.52),
                                               (-0.38, -1.10, 0.46, 0.50, 0.62, 0.50), (0.12, -1.10, 0.50, 0.46, 0.62, 0.60), (0.47, -1.16, 0.26, 0.42, 0.62, 0.44), (0.14, -0.62, 0.34, 0.30, 1.08, 0.20), (-0.40, -1.14, 0.34, 0.30, 1.12, 0.16), (-0.42, -0.10, 0.30, 0.26, 1.02, 0.20))):
        m.box(board[(i * 5) % 4 if i % 4 else 3 if i == 8 else i % 3], x - w / 2, x + w / 2, y, y + h, z - l / 2, z + l / 2, bevel=0.004)
        m.box(tape, x - 0.028, x + 0.028, y + 0.01, y + h + 0.002, z - l / 2 - 0.002, z + l / 2 + 0.002)
    c.shots(lambda side: f(f'cabin_{side}'))

    # a head lamp round the corner: x = along the body, from the middle of the car outwards; one bowl with a bulb behind a hood
    m = M('lamp')
    black, chrome, bulb, amber, clear = plain('in', '#3b3d41', 0.35, 0.6), plain('chrome', '#e6e8ea', 0.16, 1.0), plain('bulb', '#f4f3ee', 0.4), plain('amber', '#e07c1c', 0.25), plain('seam', '#23252a', 0.5)
    m.box(black, -0.40, 0.28, 0.60, 1.00, -0.13, -0.12)
    ring = lambda k, z, cx=-0.130, cy=0.815: [(cx + (x - cx) * k, cy + (y - cy) * k, z) for x, y in round_poly([(-0.275, 0.700, 0.05), (-0.005, 0.700, 0.05), (-0.005, 0.930, 0.06), (-0.275, 0.875, 0.05)], 5)]
    # (a bowl in steps, a bulb behind its hood)
    m.loft(chrome, [ring(0.16, -0.105), ring(0.42, -0.090), ring(0.43, -0.082), ring(0.70, -0.055), ring(0.71, -0.046), ring(1.0, 0.0), ring(1.03, 0.0)], cap0=True, cap1=False)
    with m.at(move(-0.130, 0.815, -0.045) @ rot_x(math.pi / 2)):
        m.lathe(chrome, [(0.001, 0.020), (0.012, 0.018), (0.0165, 0.004), (0.0165, -0.03)], seg=32, caps=(False, False))
        m.lathe(bulb, [(0.0165, -0.028), (0.020, -0.05)], seg=32, caps=(False, False))
    m.box(clear, -0.004, 0.002, 0.70, 0.93, -0.06, 0.0)
    m.loft(amber, [[(x, y, z) for x, y in ((0.004, 0.735), (0.115, 0.790), (0.098, 0.900), (0.004, 0.900))] for z in (-0.09, -0.02)], cap0=True, cap1=True)
    snapshot(f('head'), [m.build(sharp=30)], (-0.07, 0.815, 0), S.BACK, 0.46, 0.27, 1500, light='hall', dark=0.9)


# ---------------------------------------------------------------------------------------------------- the painter's

def paint(art):
    from traffic_paint import head_lamps, lin, pane, side_windows, small_lamps, swatches, tail_lamps, trims
    d = art.d
    side, over = art.pen('side'), art.pen('over')
    side.paint(), over.paint()
    swatches(art, plastic='#36383a', dark=0.014)
    art.pen('wheel').picture(art.picture('wheel'), (R + 0.01, -R - 0.01, -R - 0.01, R + 0.01), gain=0.85)
    for i in range(4):
        art.pen(f'door{i}').paint(rect(-1, -1, 1, 1))
    art.ground(0.24, 0.85, door=0.748)
    trims(art, ('lip', 'skirt'), lin('#36383a'))

    # ---- the side: doors, the rail of the sliding one, the fuel flap
    side.gap(bend([(1.185, 1.030, 0), (1.120, 0.930, 0.10), (1.075, 0.700, 0.3), (0.950, 0.480, 0.10), (0.895, 0.290, 0.05), (0.860, 0.268, 0.03), (-0.060, 0.268, 0.03), (-0.078, 0.300, 0.05), (-0.090, 1.0)]))
    side.gap(bend([(-0.090, 0.268, 0), (-0.860, 0.268, 0.03), (-0.885, 0.320, 0.05), (-0.915, 0.620, 0.6), (-0.918, 1.0)]))
    side.gap([(1.185, 1.030), (0.800, 1.585), (0.705, 1.668), (-0.088, 1.680), (-0.090, 0.99)], 0.0038)
    side.gap([(-0.092, 1.680), (-0.915, 1.680), (-0.918, 0.99)], 0.0038)
    side.gap([(-0.918, 0.942), (-1.560, 0.942)], 0.020)
    side.line([(-0.930, 0.9355), (-1.555, 0.9355)], 0.004, 0.16, k=0.8)
    side.gap([(-1.180, 0.690), (-1.335, 0.690), (-1.335, 0.840), (-1.180, 0.840)], 0.0034, True)
    side.gap([(1.560, 0.940), (1.440, 0.900), (1.310, 0.985), (1.240, 1.045)], 0.0036)                        # bonnet and wing
    side.gap([(1.560, 0.700), (1.500, 0.560)], 0.0036)                                                          # bumper and wing
    for z in (0.045, -0.225):
        side.shadow(rect(z - 0.090, 0.868, z + 0.090, 0.922, 0.02), 0.40, 0.004)
    # (rain and dust under the sills and behind the wheels: a van that works)
    side.shade(side.mask([rect(-2, 0.1, 2, 0.30)], 0.05), 0.22)
    side_windows(side, ('pane0', 'pane1', 'pane2'), art.picture('cabin_left'), cabin_frame('left', **CABIN), top=1.52,
                 posts=([(0.880, 0.9), (0.915, 0.9), (0.915, 1.7), (0.880, 1.7)],))       # (the fixed corner of the door's window)

    # ---- the front, the roof, the back
    s = lambda y, end='front', x=0.0: float(d.body.s_at(x, y, end))
    at, to = d.body.c.mark, art.facing('over')
    lid = d.face([(-0.36, 0.842, 0.03), (0.36, 0.842, 0.03), (0.60, 0.950, 0.04), (0.615, 1.030, 0.05), (-0.615, 1.030, 0.05), (-0.60, 0.950, 0.04)], 'front')
    over.gap(lid, 0.004, True)
    over.gap(d.face([(-1, 0.6955), (0, 0.6955), (1, 0.6955), (0, 0.69551)], 'front')[:51], 0.0036)            # the bumper's upper edge
    for r in d.outline_of('slot'):
        over.fill(r, 0.006), over.line(r, 0.006, 0.02, closed=True)
    # (the opening before the radiator, and the blind ones where dearer vans have fog lamps)
    for box in ((-0.40, 0.300, 0.40, 0.375),):
        over.fill(d.face([(*p, 0.02) for p in rect(*box)], 'front'), 0.004)
        for y in (0.325, 0.350):
            over.line(d.face([(-0.39, y), (0, y), (0.39, y), (0, y + 1e-5)], 'front')[:20], 0.005, 0.028)
    for m in (1, -1):
        r = d.face([(m * 0.445, 0.335, 0.02), (m * 0.525, 0.335, 0.02), (m * 0.525, 0.385, 0.02), (m * 0.445, 0.385, 0.02)][::m], 'front')
        over.fill(r, 0.016), over.line(r, 0.004, 0.004, closed=True)
    for r in d.outline_of('cowl'):
        over.fill(r, 0.020), over.line(r, 0.006, 0.004, closed=True)
        for x in np.arange(-0.5, 0.51, 0.05):
            over.line([(x, at[5] + 0.004), (x, at[5] + 0.032)], 0.012, 0.005)
    # the roof: five beads pressed into it, the gutters
    for x in (-0.44, -0.22, 0.0, 0.22, 0.44):
        for dx, k in ((-0.020, 0.16), (0.020, 0.10)):
            over.shade(over.mask(over.ribbon([(x + dx, at[7] - 0.10), (x + dx, at[9] - 0.12)], 0.016), 0.005), k)
    for m in (-1, 1):
        over.gap([(m * 0.600, at[6] + 0.06), (m * 0.622, at[7]), (m * 0.622, at[9] - 0.06)], 0.008, k=0.7)
    pane(over, d.outline_of('screen')[0], art.picture('cabin_front'), cabin_frame('front', **CABIN), to, gain=0.11, rim=0.030, seal=0.010, soft=0.003)
    pane(over, d.outline_of('rear')[0], art.picture('cabin_rear'), cabin_frame('rear', **CABIN), to, gain=0.08, rim=0.026, seal=0.010, soft=0.003)
    gate = d.face([(-0.625, 0.622, 0.03), (0.625, 0.622, 0.03), (0.630, 1.050, 0.05), (0.580, 1.760, 0.06), (-0.580, 1.760, 0.06), (-0.630, 1.050, 0.05)], 'rear')
    over.gap(gate, closed=True)
    # (the number plate's hollow with the handle above it)
    hollow = d.face([(-0.235, 0.715, 0.03), (0.235, 0.715, 0.03), (0.235, 0.930, 0.03), (-0.235, 0.930, 0.03)], 'rear')
    over.shadow(hollow, 0.24, 0.006), over.line(hollow, 0.004, 0.02, closed=True, k=0.25, soft=0.002)
    over.fill(d.face([(-0.215, 0.905, 0.01), (0.215, 0.905, 0.01), (0.215, 0.935, 0.01), (-0.215, 0.935, 0.01)], 'rear'), 0.016)
    for r in d.outline_of('skirt', 'over')[:1]:
        over.line(d.face([(-1, 0.560), (0, 0.560), (1, 0.560), (0, 0.56001)], 'rear')[:51], 0.006, 0.008, k=0.7)
    # the lamps: one bowl, brightest in its middle; behind, from above, red (light and brake), amber, the reversing lamp
    bowl = lambda k: [(-0.130 + dx * k, 0.815 + dy * k, 0.02 * k) for dx, dy in ((-0.125, -0.095), (0.10, -0.095), (0.10, 0.092), (-0.125, 0.045))]
    head_lamps(art, art.picture('head'), (-0.30, 0.68, 0.16, 0.95), [(bowl(1.0), 0.30, 0.008), (bowl(0.55), 1.0, 0.014)])
    tail_lamps(art, (0.26, 0.008, 0.010), 0.55, [
        *((-0.074, 0.848 + 0.020 * i, 0.040, 0.861 + 0.020 * i, (0.34, 0.012, 0.014), 0.85, 0.003) for i in range(9)),
        (-0.060, 0.880, 0.026, 1.000, (0.46, 0.03, 0.03), 1.0, 0.03, 0.012), (-0.078, 0.652, 0.043, 0.738, (0.42, 0.42, 0.43), 0.0)], turn=((0.46, 0.15, 0.012), 1.0))
    small_lamps(art)
    small(art)


def small(art):
    from traffic_paint import number_plate
    # three private ones (yellow), one of a carrier (black)
    for i, (cls, kana, n) in enumerate((('480', 'あ', '26-81'), ('480', 'り', '14-07'), ('480', 'か', '・・ 52'), ('580', 'そ', '73-90'))):
        number_plate(art.pen(f'plate{i}'), '朧', cls, kana, n, **(dict(ground='#1b1c1d', ink='#e6b91f') if kana == 'り' else dict(ground='#e8ba1e', ink='#17181a')))
    for i in range(4):
        p = art.pen(f'door{i}')
        if i == 1:
            p.fill(rect(-0.340, -0.034, -0.256, 0.052, 0.012), '#1d3f7d'), p.line([(-0.292, 0.040), (-0.312, 0.008), (-0.288, 0.008), (-0.306, -0.024)], 0.010, 0.75)
            p.text('朧電設', (-0.030, 0.012), 0.092, '#1d3f7d', 'Bold', gap=0.10), p.text('電気工事・照明', (-0.026, -0.070), 0.036, '#2a2c2f', 'Medium', gap=0.12)
        elif i == 3:
            p.text('生花', (-0.245, 0.010), 0.060, '#2f6b3b', 'Medium', gap=0.05), p.text('はなの木', (0.075, 0.008), 0.092, '#2f6b3b', 'Bold', gap=0.02)
            p.line([(-0.33, -0.056), (0.33, -0.056)], 0.005, '#2f6b3b')


# ---------------------------------------------------------------------------------------------------- the parts

def parts(k):
    from traffic_kit import M
    d, b = k.d, k.d.body
    s = lambda x, y, end='front': float(b.s_at(x, y, end))
    k.shell(rows=[(0.40, 0.58, 0.34), (0.88, 0.962, 0.34), (1.30, 1.66, 0.35)])
    k.wheel(FRONT, 0.716, R, 0.145, RIM, dish=0.028), k.wheel(REAR, 0.716, R, 0.145, RIM, dish=0.028)
    k.housings(0.44), k.lips(by=0.020), k.under(0.260, 0.44)
    k.plate(tuple(k.on('over', 0.0, s(0, 0.505), 0.010)), (0, 0.02, 1), 'plate0')
    k.plate(tuple(k.on('over', 0.0, s(0, 0.815, 'rear'), 0.008)), (0, 0.02, -1), 'plate0')
    # mirrors on the doors, taller than wide; black handles and wipers
    foot = k.on('side', 0.985, 1.075, 0.0)
    k.glass((0.835, 1.130, 1.035), (0.150, 0.215, 0.095), (foot.x - 0.01, foot.y, foot.z), turn=0.16, sheet='plastic', finish='matte')
    k.handles([(0.045, 0.895), (-0.225, 0.895)], long=0.165, sheet='plastic', finish='matte')
    low, high = s(0, 1.120), s(0, 1.175)
    k.wiper((0.06, low - 0.01), (-0.17, high), (-0.42, high + 0.02)), k.wiper((0.53, low - 0.01), (0.28, high), (0.03, high + 0.02))
    k.rod([k.on('over', 0.0, s(0, 1.055, 'rear'), 0.012), k.on('over', -0.30, s(0, 1.125, 'rear'), 0.014)], 0.012, 0.014)
    m = M('small')
    m.cyl(k.skin('matte', 'grey'), (-0.40, 0.250, -1.52), (-0.40, 0.238, -1.675), 0.019, seg=10, caps=(False, False))
    k.take(m, sharp=60)


if __name__ == '__main__':
    import traffic_kit
    traffic_kit.run(sys.modules['__main__'])

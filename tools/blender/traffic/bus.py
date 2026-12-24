"""
A route bus of the city, low floor, two doors on the kerb's side (in at the front, out in the middle): 10.50 × 2.49 × 3.05 m on a
wheelbase of 5.30 m, 275/70 R 22.5, two tyres a side behind. Its operator (ときわ木バス), its colours and the numbers of its lines
are invented; the places it goes to are Shinjuku's.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from traffic_shape import *  # noqa: E402,F403

NAME, LENGTH = 'bus', 10.5
PAINTS = ['#e6e2d3']
VARIANTS = [('front0', 'front1', 3, 0), ('beside0', 'beside1', 3, 0), ('back0', 'back1', 3, 0), ('plate0', 'plate1', 3, 0)]
FRONT, REAR, R, RIM = 2.80, -2.50, 0.478, 0.298
CABIN = dict(half=1.17, floor=0.36, roof=2.46, z0=-4.95, z1=4.95)
FIRM, GREEN, AMBER = 'ときわ木バス', '#17443a', '#d08a3c'
LINES = [('若31', '新宿駅西口', '曙橋・四谷三丁目'), ('曙52', '四谷駅', '若松町・曙橋'), ('戸18', '高田馬場駅', '大久保・戸山')]
HEAD = [(-0.430, 0.655, 0.05), (0.020, 0.655, 0.05), (0.075, 0.740, 0.05), (0.070, 0.905, 0.06), (-0.060, 0.945, 0.06), (-0.430, 0.900, 0.05)]
SIGNAL = [(0.005, 0.690, 0.012), (0.024, 0.690, 0.012), (0.056, 0.750, 0.012), (0.053, 0.890, 0.012), (0.005, 0.912, 0.012)]
TAIL, TURN = [(-0.170, 0.800, 0.02), (0.012, 0.800, 0.02), (0.012, 1.330, 0.02), (-0.170, 1.330, 0.02)], [(-0.158, 0.945, 0.004), (0.002, 0.945, 0.004), (0.002, 1.065, 0.004), (-0.158, 1.065, 0.004)]
HEADS, TAILS = [[0.960, 0.785, 5.180], [-0.960, 0.785, 5.180]], [[1.105, 1.180, -5.200], [-1.105, 1.180, -5.200]]
EXTRAS = {'glare': HEADS + TAILS, 'headlights': HEADS, 'taillights': TAILS}
# heights: the windows' lower and upper edge, the colour's upper edge; the bays of the windows (the joints between them)
LOW, HIGH, BAND = 1.330, 2.440, 0.985
LEFT, RIGHT = (3.440, 1.990, 0.540, -1.010, -2.200, -3.390, -4.580), (3.440, 1.990, 0.540, -0.910, -2.130, -3.355, -4.580)
DOORS = ((4.600, 3.630), (0.380, -0.860))


def design():
    outline = [
        (5.170, 0.300, 0, 0.10, 0.15), (5.238, 0.430, 0.18, 0.11, 0.17), (5.245, 1.050, 2.0, 0.11, 0.17), (5.205, 1.600, 2.0, 0.10, 0.17), (5.075, 2.500, 1.0, 0.09, 0.16),
        (4.930, 2.865, 0.26, 0.07, 0.14), (4.300, 2.960, 1.2, 0.05, 0.14), (-4.800, 2.960, 2.0, 0.05, 0.14), (-5.140, 2.880, 0.25, 0.05, 0.13), (-5.236, 1.600, 2.5, 0.05, 0.12),
        (-5.245, 0.560, 0.18, 0.05, 0.12), (-5.180, 0.330, 0, 0.05, 0.12),
    ]
    plan = Profile([(-5.4, 1.226), (-4.6, 1.2445, 1), (4.3, 1.2445, 1.0), (5.4, 1.206)])
    sect = Profile([(0.2, 0.045), (0.42, 0.006, 0.10), (0.60, 0.0, 0.10), (1.02, 0.0, 0.2), (1.28, 0.004, 0.05), (2.46, 0.052, 1.2), (3.0, 0.110)], soft=0.012)
    body = Body(outline, plan, sect)
    at = body.c.mark
    sheets = {
        # (each side as one sees it: they differ, and there are letters on them)
        'left': Sheet(4, 4, 1016, 290, (5.300, -5.300), (0.28, 2.93)), 'right': Sheet(1028, 4, 1016, 290, (-5.300, 5.300), (0.28, 2.93)),
        'over': Sheet(4, 300, 1260, 424, shares([(0.0, 215), (at[5] + 0.05, 24), (at[8] - 0.10, 180), (body.length, None)]), (-1.26, 1.26), True),
        **{f'front{i}': Sheet(1272, 300 + 80 * i, 440, 75, (-0.80, 0.80), (-0.1364, 0.1364)) for i in range(3)},
        **{f'beside{i}': Sheet(1272, 544 + 72 * i, 226, 68, (-0.500, 0.500), (-0.150, 0.150)) for i in range(3)},
        **{f'back{i}': Sheet(1506, 544 + 56 * i, 206, 52, (-0.475, 0.475), (-0.120, 0.120)) for i in range(3)},
        **{f'plate{i}': Sheet(1506 + 70 * (i % 3), 714, 66, 33, (-0.22, 0.22), (-0.11, 0.11)) for i in range(3)},
        'wheel': Sheet(1720, 300, 240, 240, (-0.482, 0.482), (-0.482, 0.482)), 'twin': Sheet(1720, 546, 240, 240, (-0.482, 0.482), (-0.482, 0.482)),
        **{n: Sheet(1972 + 20 * (i % 3), 300 + 20 * (i // 3), 14, 14, (0, 1), (0, 1)) for i, n in enumerate(('body', 'dark', 'rubber', 'chrome', 'mirror', 'grey', 'white', 'frame', 'roof', 'green'))},
    }
    d = Design(NAME, body, (2048, 800), sheets, sill=0.330, arches=[(FRONT, R, 0.560), (REAR, R, 0.560)], split=True)
    s = lambda x, y, end='front': float(body.s_at(x, y, end))
    # ---- glass: the doors down to the step, the windows as one band a side, the driver's own
    for chart, bays in (('left', LEFT), ('right', RIGHT)):
        for i, (a, b) in enumerate(((bays[0], bays[2]), (bays[3], bays[6])) if chart == 'left' else ((bays[0], bays[6]),)):
            d.add(f'band{i}', chart, dense(round_poly([(a, LOW, 0.05), (a, HIGH, 0.05), (b, HIGH, 0.05), (b, LOW, 0.05)], 3), 0.55), 'gloss', NIGHT)
    for i, (a, b) in enumerate(DOORS):
        d.add(f'door{i}', 'left', dense(rect(b, 0.385, a, HIGH + 0.02, 0.04, 3), 0.50), 'gloss', NIGHT)
    d.add('driver', 'right', dense(round_poly([(4.640, 1.080, 0.08), (4.560, 2.400, 0.12), (3.560, HIGH, 0.05), (3.560, 1.190, 0.06), (3.95, 1.190, 0.2)], 3), 0.45), 'gloss', NIGHT)
    d.add('quarter', 'left', dense(round_poly([(4.985, 1.120, 0.04), (4.905, 2.340, 0.08), (4.720, 2.400, 0.05), (4.720, 1.120, 0.04)], 3), 0.45), 'gloss')
    # the windscreen, with the board over it behind the same black glass; the back window, its board
    d.add('screen', 'over', dense(round_poly([(-1.110, s(1.09, 1.170), 0.10), (-1.060, s(1.04, 2.330), 0.04), (-1.040, s(1.02, 2.745), 0.10), (0, s(0, 2.760), 9), (1.040, s(1.02, 2.745), 0.10), (1.060, s(1.04, 2.330), 0.04), (1.110, s(1.09, 1.170), 0.10), (0, s(0, 1.150), 9)], 3), 0.40), 'gloss', NIGHT)
    d.add('rear', 'over', d.face([(-0.930, 1.560, 0.08), (0.930, 1.560, 0.08), (0.880, 2.330, 0.08), (-0.880, 2.330, 0.08)], 'rear', 3), 'gloss', NIGHT)
    d.add('hood', 'over', d.face([(-0.560, 2.410, 0.03), (0.560, 2.410, 0.03), (0.560, 2.700, 0.03), (-0.560, 2.700, 0.03)], 'rear', 2), 'gloss')
    y0, y1 = s(0.0, 2.555), s(0.0, 2.555, 'rear')
    d.add('front0', 'over', rect(-0.800, y0 - 0.1364, 0.800, y0 + 0.1364), 'gloss', ALWAYS, ('front0', lambda a, t, _: (a, t - y0)))
    d.add('back0', 'over', rect(-0.475, y1 - 0.120, 0.475, y1 + 0.120), 'gloss', ALWAYS, ('back0', lambda a, t, _: (-a, y1 - t)))
    d.add('beside0', 'left', rect(2.330, 2.070, 3.330, 2.370), 'gloss', ALWAYS, ('beside0', lambda a, y, _: (2.830 - a, y - 2.220)))
    # ---- plastic and vents: the bumper's mouth, the engine's grilles
    d.add('mouth', 'over', d.face([(-0.560, 0.385, 0.03), (0.560, 0.385, 0.03), (0.520, 0.620, 0.03), (-0.520, 0.620, 0.03)], 'front'), 'matte')
    d.add('vents', 'right', rect(-4.700, 0.560, -3.560, 1.120, 0.03), 'matte'), d.add('vents', 'left', rect(-4.660, 0.560, -4.000, 0.900, 0.03), 'matte')
    d.add('louvre', 'over', d.face([(-0.720, 0.900, 0.02), (0.720, 0.900, 0.02), (0.720, 1.180, 0.02), (-0.720, 1.180, 0.02)], 'rear'), 'matte')
    # ---- lamps
    d.add_corner('head', HEAD, 'front', 'lamp'), d.add_corner('signal', SIGNAL, 'front', 'lamp', BLINK)
    d.add_corner('tail', TAIL, 'rear', 'lamp'), d.add_corner('turn', TURN, 'rear', 'lamp', BLINK)
    d.add('blinker', 'side', rect(2.600, 1.080, 2.690, 1.118, 0.012), 'lamp', BLINK)
    for m in (1, -1):
        d.add('stop', 'over', d.face([(m * 0.900, 2.500, 0.01), (m * 1.040, 2.500, 0.01), (m * 1.040, 2.560, 0.01), (m * 0.900, 2.560, 0.01)][::m], 'rear'), 'lamp', BRAKE)
        d.add('reflector', 'over', d.face([(m * 1.000, 0.560), (m * 1.110, 0.560), (m * 1.110, 0.615), (m * 1.000, 0.615)][::m], 'rear'), 'lamp', UNLIT)
    return d


# ---------------------------------------------------------------------------------------------------- pictures

def pictures(work):
    import traffic_scenes as S
    from traffic_kit import M, move, plain, rot_x, snapshot
    f = lambda n: os.path.join(work, n + '.png')

    def plate(deep):
        def face(m):
            # a steel wheel with ten hand holes and ten nuts; behind, the disc lies deep in the rim
            steel, shade, black = plain('steel', '#b6b8b9', 0.45), plain('shade', '#68696b', 0.6), plain('black', '#161618', 0.6)
            S.lip(m, steel, RIM, deep=0.05 + deep, wide=0.013)
            m.lathe(steel, [(RIM - 0.015, -0.050 - deep), (0.238, -0.055 - deep), (0.205, -0.020 - deep), (0.150, 0.0 - deep), (0.125, 0.0 - deep), (0.001, 0.0 - deep)], seg=96, caps=(False, False))
            for k in range(10):
                a = 2 * math.pi * (k + 0.5) / 10
                with m.at(move(0.222 * math.cos(a), 0, 0.222 * math.sin(a))):
                    m.lathe(black, [(0.001, -0.026 - deep), (0.0200, -0.026 - deep), (0.0210, -0.050 - deep)], seg=20, caps=(False, False))
            m.lathe(shade, [(0.001, 0.055 - deep), (0.070, 0.050 - deep), (0.084, 0.036 - deep), (0.088, -0.002 - deep)], seg=40, caps=(False, False))
            S.ring_of(m, shade, 10, 0.150, 0.014, -0.004 - deep, 0.026 - deep)
        return face
    S.wheel_picture(f('wheel'), R, RIM, plate(0.0)), S.wheel_picture(f('twin'), R, RIM, plate(0.10))

    # ---- the inside: seats, poles and lit ceiling, a handful of passengers
    posts = [(z, z, 0.12) for z in (3.50, 1.99, 0.46, -0.94, -2.17, -3.37, -4.60)]
    c = S.Cabin(**CABIN, belt=1.30, screen=4.75, tail=-4.90, pillars=posts, top=1.10, trim='#a9aaa4', lining='#c9c8c0', back_belt=1.52)
    m = c.things
    cloth, metal, bar, black, dash, pale = plain('cloth', '#2f5a8c', 0.95), plain('metal', '#8a8c8e', 0.4), plain('bar', '#d98a1e', 0.5), plain('black', '#141416', 0.6), plain('dash', '#2b2b2e', 0.8), plain('pale', '#d4d3cb', 0.9)
    glow = plain('tube', '#ffffff', 0.5, glow='#fff3df', strength=2.4)
    for x in (-0.62, 0.62):
        m.box(glow, x - 0.05, x + 0.05, 2.425, 2.445, -4.6, 3.4)
    # a floor that rises behind the middle door, the wheels' boxes, seats in rows and along the walls
    m.box(plain('floor', '#5b5d60', 0.9), -1.17, 1.17, 0.36, 0.66, -4.95, -1.05), m.box(pale, -1.17, -0.62, 0.36, 0.95, 2.25, 3.35), m.box(pale, 0.62, 1.17, 0.36, 0.95, 2.25, 3.35)
    m.box(pale, -1.17, -0.62, 0.66, 1.0, -3.05, -1.95), m.box(pale, 0.62, 1.17, 0.66, 1.0, -3.05, -1.95)
    rows = [(x, z, 1.02) for z in (-1.45, -2.25, -3.05, -3.85) for x in (-0.93, -0.48, 0.48, 0.93)] + [(x, -4.60, 1.05) for x in (-0.92, -0.46, 0.0, 0.46, 0.92)] + [(-0.90, z, 0.82) for z in (1.75, 0.95, 0.15, -0.65)] + [(0.90, 1.25, 0.82)]
    for x, z, y in rows:
        S.seat(m, cloth, metal, x, z, y=y, w=0.43, high=0.62, lean=12, rest=False, depth=0.42)
    for x, z in ((-0.62, 2.1), (0.62, 2.1), (-0.62, 0.75), (0.62, 0.55), (-0.62, -0.95), (0.62, -0.98), (-0.30, -1.5), (0.30, -1.5), (-0.30, -3.1), (0.30, -3.1)):
        m.cyl(bar, (x, 0.4, z), (x, 2.45, z), 0.016, seg=8)
    for x in (-0.62, 0.62):
        m.cyl(bar, (x, 2.05, 3.3), (x, 2.05, -1.4), 0.014, seg=8)
        for k in range(16):
            m.box(pale, x - 0.03, x + 0.03, 1.80, 1.90, 3.1 - 0.28 * k, 3.115 - 0.28 * k)          # the straps
    skin, hair = [plain(f'skin{i}', v, 0.8) for i, v in enumerate(('#c79a7a', '#b98b6c'))], plain('hair', '#17130f', 0.9)
    coats = [plain(f'coat{i}', v, 0.95) for i, v in enumerate(('#23262e', '#4a3f38', '#7d7a70', '#2d3b2f', '#5a2a30', '#1c2c48'))]

    def person(x, y, z, k, stands=False):
        base = y if not stands else 1.12
        m.loft(coats[k % 6], [[(x + a * w, base + h, z + b * t + 0.10) for a, b in ((-1, -0.6), (-0.6, -1), (0.6, -1), (1, -0.6), (1, 0.6), (0.6, 1), (-0.6, 1), (-1, 0.6))] for h, w, t in ((-0.02, 0.19, 0.12), (0.30, 0.20, 0.12), (0.50, 0.215, 0.11), (0.57, 0.12, 0.08), (0.60, 0.06, 0.06))])
        if stands:
            m.box(coats[(k + 1) % 6], x - 0.16, x + 0.16, 0.36, 1.14, z, z + 0.20, bevel=0.05)
        for mat, r, dy, dz in ((skin[k % 2], 0.092, 0.0, 0.015), (hair, 0.100, 0.034, -0.030)):
            m.lathe(mat, [(r * math.sin(t), base + 0.72 + dy - 1.15 * r * math.cos(t)) for t in np.linspace(0.02, math.pi - 0.02, 10)], seg=16, cx=x, cz=z + 0.10 + dz, caps=(False, False))
    for k, (x, z) in enumerate(((-0.93, -1.45), (0.93, -1.45), (0.48, -2.25), (-0.93, -3.05), (0.93, -3.85), (-0.46, -4.60), (0.92, -4.60), (-0.90, 1.75), (-0.90, 0.15), (0.90, 1.25))):
        person(x, 1.04 if z < -1 else 0.84, z, k)
    person(0.35, 0, 1.6, 3, True), person(-0.30, 0, 0.35, 4, True)
    # the driver's place: a wall behind it, the wheel, the fare box
    S.seat(m, plain('own', '#26282c', 0.95), metal, -0.72, 3.72, y=0.98, w=0.48, high=0.66, lean=10), person(-0.72, 1.00, 3.74, 5)
    m.box(plain('wall', '#77787a', 0.8), -1.15, -0.30, 0.40, 1.95, 3.46, 3.50), S.helm(m, black, -0.72, 1.16, 4.34, r=0.225, tilt=62)
    m.loft(dash, [[(x, y, z) for z, y in ((4.93, 0.60), (4.93, 1.10), (4.70, 1.14), (4.52, 1.04), (4.50, 0.80))] for x in (-1.15, -0.05)])
    m.box(metal, 0.02, 0.24, 0.40, 1.25, 4.20, 4.50, bevel=0.02), m.box(black, -0.95, -0.55, 2.05, 2.30, 4.70, 4.76, bevel=0.02)
    c.shots(lambda side: f(f'cabin_{side}'), sides=('left', 'right', 'front', 'rear'), px=190, light=0.55, samples=48, rise=(0.20, 0.07))

    # the head lamps round the corner: two bowls in a dark case, the indicator at the outer end
    m = M('lamp')
    black, chrome, milk, amber = plain('in', '#1d1e21', 0.35), plain('chrome', '#d9dbdf', 0.14, 1.0), plain('milk', '#eceded', 0.4), plain('amber', '#d47c1c', 0.3)
    m.box(black, -0.50, 0.12, 0.60, 1.00, -0.12, -0.11)
    for x, r in ((-0.310, 0.082), (-0.118, 0.082)):
        with m.at(move(x, 0.785, -0.005) @ rot_x(math.pi / 2)):
            m.lathe(chrome, [(0.010, -0.085), (0.036, -0.070), (0.062, -0.040), (r, 0.0), (r + 0.004, 0.003), (r + 0.006, -0.04)], seg=64, caps=(False, False))
            m.lathe(milk, [(0.001, -0.045), (0.010, -0.048), (0.011, -0.085)], seg=24, caps=(False, False))
    m.loft(amber, [[(x, y, z) for x, y, _ in SIGNAL] for z in (-0.06, -0.02)])
    snapshot(f('head'), [m.build(sharp=30)], (-0.18, 0.800, 0), S.BACK, 0.56, 0.34, 1100, light='hall', dark=0.9)


# ---------------------------------------------------------------------------------------------------- the painter's

def paint(art):
    from traffic_paint import both, head_lamps, pane, side_windows, small_lamps, swatches, tail_lamps, trims
    d = art.d
    pens, over = {n: art.pen(n) for n in ('left', 'right')}, art.pen('over')
    over.paint()
    for p in pens.values():
        p.paint()
    swatches(art, frame='#2b2c2f', roof='#b9b8ae', green=GREEN)
    for n in ('wheel', 'twin'):
        art.pen(n).picture(art.picture(n), (R + 0.01, -R - 0.01, -R - 0.01, R + 0.01), gain=0.80)
    # ---- the colours: green below, a line of amber over it, ivory above
    band, line = [(-9, 0), (9, 0), (9, BAND), (-9, BAND)], [(-9, BAND + 0.012), (9, BAND + 0.012), (9, BAND + 0.047), (-9, BAND + 0.047)]
    for p in pens.values():
        p.fill(band, GREEN), p.fill(line, AMBER)
    for end in ('front', 'rear'):
        for (y0, y1), c in (((0.2, BAND), GREEN), ((BAND + 0.012, BAND + 0.047), AMBER)):
            over.fill(d.face([(-1.4, y0), (1.4, y0), (1.4, y1), (-1.4, y1)], end, 2), c)
    art.ground(0.25, 1.1)
    trims(art, ('mouth', 'vents', 'louvre'))

    # ---- the sides: panels, flaps, the windows and doors with what is behind them
    for chart, p in pens.items():
        bays, post = LEFT if chart == 'left' else RIGHT, lambda z, w=0.055: [(z - w, 0), (z + w, 0), (z + w, 3), (z - w, 3)]
        p.gap([(5.2, BAND - 0.10), (-5.2, BAND - 0.10)], 0.005, k=0.7), p.gap([(-9, 2.560), (9, 2.560)], 0.006, k=0.5)
        for z in (1.95, 1.05, 0.55, -1.00, -1.60, -3.40, -4.75):
            p.gap([(z, 0.33), (z, BAND - 0.10)], 0.005, k=0.7)
        for r in d.outline_of('vents', chart):
            for y in np.arange(0.590, 1.10, 0.045):
                p.lay(both(p.mask([rect(-9, y, 9, y + 0.014)]), p.mask([r])), 0.035, 0.0)
        names, inside_ = [n for n in ('band0', 'band1', 'driver', 'door0', 'door1') if d.outline_of(n, chart)], (art.picture(f'cabin_{chart}'), cabin_frame(chart, **CABIN))
        for n in names:
            for r in d.outline_of(n, chart):
                pane(p, r, *inside_, rim=0.0, seal=0.012, gain=0.085, lit=0.35 if n == 'driver' else 0.6 if n == 'door0' else 0.95)
                hole = p.mask([r])
                if n.startswith('band'):
                    for z in bays:
                        p.lay(both(p.mask([post(z)]), hole), 0.006, 1.0)
                    p.lay(both(p.mask([rect(-9, 2.050, 9, 2.076)]), hole), 0.010, 1.0)          # the upper panes slide
                    p.lay(both(p.mask([rect(-9, HIGH - 0.055, 9, 3)]), hole), 0.006, 1.0)
                elif n == 'driver':
                    p.lay(both(p.mask([post(4.12, 0.018)]), hole), 0.006, 1.0)
                p.line(r, 0.024 if n.startswith('door') else 0.016, 0.004, 1.0, closed=True)
        for r in d.outline_of('quarter', chart):
            p.fill(r, 0.006, 1.0), p.line(r, 0.014, 0.004, 1.0, closed=True)
        if chart == 'left':
            for a, b in DOORS:
                mid = (a + b) / 2
                for z, w in ((mid, 0.034), (a - 0.045, 0.030), (b + 0.045, 0.030)):
                    p.fill(rect(z - w, 0.395, z + w, HIGH), 0.012, 1.0)
                for y in (0.400, HIGH - 0.050):
                    p.fill(rect(b, y, a, y + 0.055), 0.012, 1.0)
                for z in (mid - 0.075, mid + 0.075):
                    p.line([(z, 0.95), (z, 1.55)], 0.018, '#c9962c', 1.0)
                p.gap(rect(b - 0.035, 0.350, a + 0.035, HIGH + 0.070, 0.03), 0.006, True)
            p.fill(rect(2.280, 2.045, 3.385, 2.395, 0.02), 0.006, 1.0)
            for z, t, c in ((3.545, '入口', '#1d4c8f'), (-0.955, '出口', '#a8322a')):
                p.fill(rect(z - 0.062, 1.45, z + 0.062, 1.83, 0.015), c, 0.0)
                for i, ch in enumerate(t):
                    p.text(ch, (z, 1.73 - 0.17 * i), 0.135, 0.85, 'Bold', a=0.0, flip=True)
    # what is written on it (each side reads from its left to its right)
    p = pens['left']
    p.text(FIRM, (1.700, 1.165), 0.190, '#1a3a33', 'Bold', gap=0.10, flip=True), p.text('T-317', (-3.350, 1.165), 0.110, '#1a3a33', 'Medium', gap=0.05, flip=True), p.text('ノンステップバス', (1.310, 0.700), 0.150, 0.75, 'Medium', gap=0.05, flip=True)
    p = pens['right']
    p.text(FIRM, (0.800, 1.165), 0.190, '#1a3a33', 'Bold', gap=0.10), p.text('T-317', (-2.900, 1.165), 0.110, '#1a3a33', 'Medium', gap=0.05), p.text('ノンステップバス', (0.600, 0.700), 0.150, 0.75, 'Medium', gap=0.05)

    # ---- the front
    s = lambda y, end='front', x=0.0: float(d.body.s_at(x, y, end))
    to = art.facing('over')
    level = lambda x, y, w, colour, k=1.0, end='front': over.line(d.face([(-x, y), (0, y), (x, y), (0, y + 1e-5)], end)[:int(2 * np.ceil(x / 0.04)) + 1], w, colour, 0.0, k)
    scr = d.outline_of('screen')[0]
    pane(over, scr, art.picture('cabin_front'), cabin_frame('front', **CABIN), to, gain=0.095, rim=0.045, seal=0.012, soft=0.003, lit=0.30)
    over.lay(both(over.mask([d.face([(-1.3, 2.350), (1.3, 2.350), (1.3, 2.90), (-1.3, 2.90)], 'front', 2)]), over.mask([scr])), 0.006, 1.0)
    level(1.20, 1.105, 0.006, 0.006, 0.7), level(1.20, 0.660, 0.006, 0.006, 0.7)
    for y in (0.430, 0.475, 0.520, 0.565):
        level(0.52, y, 0.010, 0.030)
    # (on a green ground: the operator's sign, a leaf)
    over.text(FIRM, (0, s(0.800)), 0.115, 0.80, 'Medium', gap=0.12)
    # ---- the back
    pane(over, d.outline_of('rear')[0], art.picture('cabin_rear'), cabin_frame('rear', **CABIN), to, gain=0.080, rim=0.045, seal=0.012, soft=0.003, lit=0.85)
    for r in d.outline_of('hood'):
        over.fill(r, 0.006, 1.0), over.line(r, 0.010, 0.004, 1.0, closed=True)
    over.gap(d.face([(-0.860, 0.560, 0.05), (0.860, 0.560, 0.05), (0.860, 1.440, 0.05), (-0.860, 1.440, 0.05)], 'rear'), 0.007, True)
    for y in np.arange(0.925, 1.17, 0.034):
        level(0.70, y, 0.011, 0.035, end='rear')
    over.text(FIRM, (-0.42, s(1.300, 'rear', 0.42)), 0.110, '#1a3a33', 'Bold', gap=0.10, turn=np.pi), over.text('T-317', (0.55, s(1.300, 'rear', 0.55)), 0.085, '#1a3a33', 'Medium', gap=0.05, turn=np.pi)
    # ---- the lamps
    head_lamps(art, art.picture('head'), (-0.46, 0.630, 0.10, 0.970), [(disc(-0.118, 0.785, 0.072, 24), 0.90, 0.010), (disc(-0.310, 0.785, 0.072, 24), 0.35, 0.010)])
    tail_lamps(art, (0.10, 0.006, 0.007), 0.15, [
        *((-0.150 + 0.0375 * i, 1.090 + 0.0375 * j, -0.150 + 0.0375 * i + 0.029, 1.090 + 0.0375 * j + 0.029, (0.40, 0.014, 0.016), 1.0, 0.010) for i in range(4) for j in range(6)),
        (-0.150, 0.825, -0.008, 0.922, (0.40, 0.40, 0.41), 0.0, 0.012)], turn=((0.40, 0.13, 0.012), 1.0))
    small_lamps(art)
    small(art)


def small(art):
    from traffic_paint import FONTS, number_plate
    from PIL import ImageFont
    lit = (1.0, 0.44, 0.07)

    def board(p, words, w, h):
        """light points on black: [(the words, from x to x, the letters' middle and height, their weight)], drawn together where they are too long"""
        p.fill(rect(-2, -1, 2, 1), 0.004, 1.0)
        for t, x0, x1, y, high, font in words:
            long = ImageFont.truetype(FONTS.format(font), 96).getlength(t) / 96 * high / 0.92
            p.text(t, ((x0 + x1) / 2, y), high, lit, font, wide=min(1.0, (x1 - x0) / long))
        for x in np.arange(-w, w, 0.0143):
            p.shade(p.mask([rect(x, -h, x + 0.0031, h)]), 0.55)
        for y in np.arange(-h, h, 0.0143):
            p.shade(p.mask([rect(-w, y, w, y + 0.0031)]), 0.55)

    for i, (n, to, by) in enumerate(LINES):
        board(art.pen(f'front{i}'), [(n, -0.775, -0.390, 0, 0.190, 'Bold'), (to, -0.300, 0.770, 0, 0.205, 'Bold')], 0.80, 0.1364)
        board(art.pen(f'beside{i}'), [(n, -0.485, -0.265, 0, 0.115, 'Bold'), (to, -0.215, 0.480, 0.060, 0.125, 'Bold'), (by, -0.215, 0.480, -0.082, 0.078, 'Medium')], 0.50, 0.150)
        board(art.pen(f'back{i}'), [(n, -0.460, -0.205, 0, 0.125, 'Bold'), (to, -0.145, 0.460, 0, 0.115, 'Bold')], 0.475, 0.120)
        number_plate(art.pen(f'plate{i}'), '朧', '200', 'かきく'[i], ('10-52', '・3 31', '・7 64')[i], ground='#0f5a33', ink='#eef0ea', w=0.44, h=0.22)


# ---------------------------------------------------------------------------------------------------- the parts

def parts(k):
    from traffic_kit import M, rounded
    d, b = k.d, k.d.body
    s = lambda x, y, end='front': float(b.s_at(x, y, end))
    k.shell(most=0.90, cols=(0.0, 0.40, 0.76), rows=[(0.60, 1.02, 0.90), (1.28, 1.86, 0.90)], clear=0.020)
    k.wheel(FRONT, 1.205, R, 0.270, RIM), k.wheel(REAR, 1.205, R, 0.270, RIM, dish=0.10, sheet='twin', twin=0.318)
    k.housings(0.62), k.lips(by=0.03, sheet='green'), k.under(0.360, 0.62)
    dark, frame, roof = (k.skin('matte', n) for n in ('dark', 'frame', 'roof'))
    # ---- on the roof: the air conditioning, two hatches, an aerial
    m = M('roof')
    top = lambda z: float(b.over(np.array([0.0]), np.array([float(np.interp(-z, -b.c.p[:, 0], b.c.s))]))[0, 1])
    for z0, z1, w, h in ((-3.30, -0.70, 0.86, 0.125), (-4.55, -3.95, 0.33, 0.055), (1.75, 2.35, 0.33, 0.055)):
        y = top((z0 + z1) / 2)
        ring = lambda q, e: [(x, q, (z0 + z1) / 2 + z) for x, z in rounded(2 * (w - e), z1 - z0 - 2 * e, 0.09, 2)]
        m.loft(roof, [ring(y - 0.05, 0), ring(y + 0.55 * h, 0.01), ring(y + h, 0.07)], cap0=False)
    k.take(m, sharp=40)
    # ---- mirrors on arms before the front pillars, one that shows the kerb; wipers; plates
    m = M('arms')
    for x0, y0, x1, y1, z1 in ((1.085, 2.560, 1.360, 2.450, 5.330), (-1.085, 2.560, -1.360, 2.450, 5.330)):
        p = k.on('over', x0, s(abs(x0), y0), 0.0)
        m.tube(dark, [tuple(p), (x1 * 0.93, y0 + 0.02, z1 - 0.02), (x1, y1, z1), (x1, y1 - 0.16, z1)], 0.018, seg=6)
    k.take(m, sharp=60)
    k.glass((1.365, 2.080, 5.330), (0.215, 0.420, 0.090), (1.360, 2.330, 5.330), turn=0.12, sheet='dark', finish='matte')
    low = s(0, 1.215)
    for x0, x1, x2 in ((0.12, -0.30, -0.98), (0.92, 0.50, -0.08)):
        k.wiper((x0, low - 0.05), (x1, low + 0.115), (x2, low + 0.145))
    k.plate(tuple(k.on('over', 0.0, s(0, 0.500), 0.012)), (0, 0, 1), 'plate0', w=0.44, h=0.22), k.plate(tuple(k.on('over', 0.0, s(0, 0.690, 'rear'), 0.012)), (0, 0, -1), 'plate0', w=0.44, h=0.22)
    # the exhaust, on the right behind
    m = M('small')
    m.cyl(k.skin('matte', 'grey'), (-0.95, 0.300, -5.02), (-0.95, 0.290, -5.235), 0.050, seg=12, caps=(False, False))
    k.take(m, sharp=60)


if __name__ == '__main__':
    import traffic_kit
    traffic_kit.run(sys.modules['__main__'])

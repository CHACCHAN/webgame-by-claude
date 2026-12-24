"""
A two-ton box truck, the kind that brings everything to the shops: cab over the engine, an aluminium box, 6.20 × 1.90 × 2.95 m
on a wheelbase of 3.36 m, 195/85 R 16, two tyres a side behind. The haulier (霧笛運輸) is invented, as is the florist (はなの木); a third
one is plain, as those are that are rented out.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from traffic_shape import *  # noqa: E402,F403

NAME, LENGTH = 'truck', 6.2
PAINTS = ['#e2e4e3']
# (all by one throw of the dice: whose truck it is)
VARIANTS = [('plate0', 'plate1', 3, 0), ('box0', 'box1', 3, 0), ('gate0', 'gate1', 3, 0), ('door0', 'door1', 3, 0), ('brow0', 'brow1', 3, 0)]
FRONT, REAR, R, RIM = 2.02, -1.34, 0.370, 0.214
CABIN = dict(half=0.76, floor=0.92, roof=2.10, z0=1.50, z1=3.02)
# the box: its half width, floor and roof, its ends
W, Y0, Y1, Z0, Z1 = 0.940, 0.930, 2.950, -3.060, 1.330
FIRM = '霧笛運輸'
HEAD = [(-0.300, 0.742, 0.03), (0.030, 0.742, 0.04), (0.088, 0.800, 0.03), (0.082, 0.990, 0.04), (-0.110, 0.990, 0.05), (-0.300, 0.905, 0.04)]
SIGNAL = [(0.010, 0.762, 0.012), (0.034, 0.762, 0.012), (0.074, 0.806, 0.012), (0.069, 0.972, 0.012), (0.010, 0.972, 0.012)]
HEADS, TAILS = [[0.640, 0.840, 3.040], [-0.640, 0.840, 3.040]], [[0.715, 0.720, -3.085], [-0.715, 0.720, -3.085]]
# (looks: which of the three it is can be told from afar, so the picture for that has all of them: `tools/traffic-wrap.ts`)
EXTRAS = {'looks': 3, 'glare': HEADS + TAILS, 'headlights': HEADS, 'taillights': TAILS, 'turns': [[0.840, 0.880, 2.930], [-0.840, 0.880, 2.930], [0.840, 0.720, -3.085], [-0.840, 0.720, -3.085]]}


def design():
    # the cab: the bumper, the front, the windscreen, the roof, the wall before the box
    outline = [
        (3.005, 0.345, 0, 0.050, 0.08), (3.085, 0.420, 0.09, 0.060, 0.10), (3.088, 0.625, 0.12, 0.060, 0.10), (3.062, 0.700, 0.12, 0.060, 0.10), (3.035, 1.255, 0.50, 0.060, 0.10),
        (2.735, 2.075, 0.20, 0.045, 0.085), (2.500, 2.185, 0.35, 0.030, 0.080), (1.950, 2.215, 3, 0.025, 0.080), (1.500, 2.195, 0.09, 0.020, 0.060), (1.452, 1.950, 0.3, 0.008, 0.040), (1.450, 0.795, 0, 0.005, 0.030),
    ]
    plan = Profile([(1.2, 0.8455), (2.35, 0.8475, 3), (3.2, 0.822)])
    # (a pressed line under the window, another over the wheel)
    sect = Profile([(0.3, 0.030), (0.42, 0.006, 0.05), (0.60, 0.0, 0.10), (0.905, 0.0, 0.03), (0.930, 0.004, 0.03), (1.175, 0.002, 0.10), (1.215, 0.0, 0.03), (1.255, 0.010, 0.03), (1.33, 0.017, 0.06), (2.10, 0.078, 1.5), (2.4, 0.115)], soft=0.012)
    body = Body(outline, plan, sect, flares=[(FRONT, R, 0.465, 0.012, 0.06)])
    at = body.c.mark
    sheets = {
        'side': Sheet(4, 4, 306, 337, (1.36, 3.16), (0.28, 2.26)),
        'over': Sheet(316, 4, 600, 337, shares([(0.0, 250), (at[5] + 0.05, 60), (body.length, None)]), (-0.86, 0.86), True),
        # (what differs from truck to truck: each kind of picture in a row or a column, the next one a step further)
        **{f'box{i}': Sheet(4, 347 + 225 * i, 472, 219, (-2.195, 2.195), (Y0, Y1)) for i in range(3)},
        **{f'gate{i}': Sheet(482 + 180 * i, 347, 174, 219, (-W, W), (Y0, Y1)) for i in range(3)},
        'wheel': Sheet(482, 572, 204, 204, (-0.372, 0.372), (-0.372, 0.372)), 'twin': Sheet(692, 572, 204, 204, (-0.372, 0.372), (-0.372, 0.372)),
        **{f'plate{i}': Sheet(902, 572 + 66 * i, 118, 59, (-0.165, 0.165), (-0.0825, 0.0825)) for i in range(3)},
        **{f'door{i}': Sheet(482, 782 + 79 * i, 260, 73, (-0.36, 0.36), (-0.101, 0.101)) for i in range(3)},
        **{f'brow{i}': Sheet(748, 782 + 79 * i, 236, 73, (-0.30, 0.30), (-0.093, 0.093)) for i in range(3)},
        'cluster': Sheet(920, 4, 100, 34, (-0.170, 0.170), (-0.058, 0.058)),
        **{n: Sheet(924 + 20 * (i % 4), 50 + 20 * (i // 4), 14, 14, (0, 1), (0, 1)) for i, n in enumerate(('body', 'dark', 'rubber', 'chrome', 'mirror', 'grey', 'white', 'rail', 'frame', 'panel', 'steel', 'amber', 'red'))},
    }
    # (the cab ends higher behind the wheel than before it)
    d = Design(NAME, body, (1024, 1024), sheets, sill=lambda z: 0.800 if z < FRONT else 0.365, arches=[(FRONT, R, 0.452)])
    s = lambda x, y, end='front': float(body.s_at(x, y, end))
    # ---- plastic: the bumper's lower edge and its mouth, the slot between the lamps, the well of the wipers, the step
    d.add('lip', 'over', d.face([(-1, 0.1), (1, 0.1), (1, 0.440), (-1, 0.440)], 'front'), 'matte')
    d.add('lip', 'side', [(3.3, 0.1), (3.3, 0.440), (2.0, 0.440), (2.0, 0.1)], 'matte')
    d.add('mouth', 'over', d.face([(-0.480, 0.462, 0.025), (0.480, 0.462, 0.025), (0.440, 0.600, 0.025), (-0.440, 0.600, 0.025)], 'front'), 'matte')
    d.add('slot', 'over', d.face([(-0.455, 0.765, 0.02), (0.455, 0.765, 0.02), (0.470, 0.905, 0.02), (-0.470, 0.905, 0.02)], 'front'), 'matte')
    d.add('cowl', 'over', dense(round_poly([(-0.745, s(0.73, 1.225), 0.03), (0.745, s(0.73, 1.225), 0.03), (0.735, s(0.72, 1.306), 0.02), (0, s(0, 1.300), 5), (-0.735, s(0.72, 1.306), 0.02)], 4), 0.10), 'matte')
    for m in (1, -1):
        d.add('blind', 'over', d.face([(m * 0.560, 0.480, 0.04), (m * 0.690, 0.480, 0.04), (m * 0.690, 0.590, 0.04), (m * 0.560, 0.590, 0.04)][::m], 'front'), 'matte')
    # ---- glass
    d.add('pane', 'side', dense(round_poly([(2.760, 1.300, 0.02), (2.520, 1.985, 0.07), (2.410, 2.040, 0.06), (1.700, 2.040, 0.03), (1.700, 1.268, 0.03), (2.30, 1.268, 0.4)], 4), 0.14), 'gloss')
    d.add('screen', 'over', dense(round_poly([(-0.735, s(0.72, 1.308), 0.05), (-0.690, s(0.68, 2.020), 0.06), (0.0, s(0.0, 2.040), 3), (0.690, s(0.68, 2.020), 0.06), (0.735, s(0.72, 1.308), 0.05), (0, s(0, 1.302), 5)], 4), 0.10), 'gloss')
    # ---- lamps
    d.add_corner('head', HEAD, 'front', 'lamp'), d.add_corner('signal', SIGNAL, 'front', 'lamp', BLINK)
    d.add('blinker', 'side', rect(2.560, 1.085, 2.620, 1.112, 0.010), 'lamp', BLINK)
    # ---- the firm: on the doors and over the slot
    d.letter('door0', (1.780, 0.985, 2.500, 1.187))
    y0 = s(0.0, 1.075)
    d.add('brow0', 'over', rect(-0.300, y0 - 0.093, 0.300, y0 + 0.093), 'paint', None, ('brow0', lambda a, t, _: (a, t - y0)))
    return d


# ---------------------------------------------------------------------------------------------------- pictures

def pictures(work):
    import traffic_scenes as S
    from traffic_kit import M, move, plain, rot_x, snapshot
    f = lambda n: os.path.join(work, n + '.png')

    def plate(deep):
        def face(m):
            # a pressed steel wheel with six holes, five nuts; behind, the disc lies deep in the rim
            steel, shade, black = plain('steel', '#b3b5b6', 0.5), plain('shade', '#66686a', 0.6), plain('black', '#17171a', 0.6)
            S.lip(m, steel, RIM, deep=0.05 + deep, wide=0.010)
            m.lathe(steel, [(RIM - 0.012, -0.050 - deep), (0.168, -0.052 - deep), (0.150, -0.030 - deep), (0.100, -0.012 - deep), (0.092, -0.014 - deep), (0.040, -0.014 - deep), (0.001, -0.014 - deep)], seg=96, caps=(False, False))
            for k in range(6):
                a = 2 * math.pi * (k + 0.5) / 6
                with m.at(move(0.134 * math.cos(a), 0, 0.134 * math.sin(a))):
                    m.lathe(black, [(0.001, -0.0140 - deep), (0.0170, -0.0140 - deep), (0.0180, -0.030 - deep)], seg=24, caps=(False, False))
                    m.lathe(shade, [(0.0170, -0.0170 - deep), (0.0180, -0.0125 - deep), (0.0215, -0.0280 - deep)], seg=24, caps=(False, False))
            m.lathe(shade, [(0.001, 0.030 - deep), (0.040, 0.028 - deep), (0.048, 0.020 - deep), (0.050, -0.016 - deep)], seg=40, caps=(False, False))
            S.ring_of(m, shade, 5, 0.072, 0.012, -0.016 - deep, 0.008 - deep)
        return face
    S.wheel_picture(f('wheel'), R, RIM, plate(0.0)), S.wheel_picture(f('twin'), R, RIM, plate(0.075))

    c = S.Cabin(**CABIN, belt=1.265, screen=2.66, tail=1.52, pillars=[(1.60, 1.60, 0.12)], top=0.66, trim='#4b4c50', lining='#9a988f')
    m = c.things
    cloth, metal, black, dash = plain('cloth', '#33353b', 0.95), plain('metal', '#777777', 0.4), plain('black', '#141416', 0.6), plain('dash', '#2b2b2e', 0.8)
    for x, w in ((-0.42, 0.50), (0.14, 0.44), (0.52, 0.40)):
        S.seat(m, cloth, metal, x, 1.74, y=1.26, w=w, high=0.56, lean=12)
    m.box(plain('wall', '#5b5b5c', 0.9), -0.76, 0.76, 0.92, 2.10, 1.44, 1.50)
    m.loft(dash, [[(x, y, z) for z, y in ((3.00, 0.95), (3.00, 1.265), (2.86, 1.285), (2.66, 1.250), (2.62, 1.06), (2.72, 0.92))] for x in (-0.75, 0.75)])
    m.box(dash, -0.62, -0.24, 1.20, 1.360, 2.64, 2.82, bevel=0.03)
    m.box(black, -0.12, 0.12, 1.22, 1.38, 2.66, 2.70, bevel=0.01)
    m.box(plain('paper', '#d8d6ce', 0.9), 0.25, 0.50, 1.285, 1.292, 2.74, 2.90)       # the way-bills on the dashboard
    S.helm(m, black, -0.42, 1.34, 2.46, r=0.21, tilt=52)
    m.box(black, -0.12, 0.12, 1.86, 1.93, 2.60, 2.63, bevel=0.015)
    c.shots(lambda side: f(f'cabin_{side}'), sides=('left', 'front'))

    # a head lamp round the corner: one large bowl behind ribbed glass, the indicator at the outer end
    m = M('lamp')
    black, chrome, glass, amber = plain('in', '#26272a', 0.4), plain('chrome', '#d9dbdf', 0.16, 1.0), plain('ribs', '#aeb2b8', 0.10, 0.7), plain('amber', '#d47c1c', 0.3)
    m.box(black, -0.36, 0.14, 0.68, 1.04, -0.10, -0.09)
    bowl = [(-0.285, 0.758), (-0.010, 0.758), (-0.010, 0.972), (-0.112, 0.972), (-0.285, 0.894)]
    mid = (-0.135, 0.850)
    m.loft(chrome, [[(mid[0] + (x - mid[0]) * k, mid[1] + (y - mid[1]) * k, z) for x, y in bowl] for k, z in ((1.0, 0.0), (0.86, -0.030), (0.62, -0.055), (0.30, -0.072), (0.10, -0.078))])
    for i in range(12):
        x = -0.272 + 0.0225 * i
        m.box(glass, x - 0.0014, x + 0.0014, 0.765, min(0.965, 0.902 + (x + 0.285) * 0.45), 0.002, 0.006)
    m.loft(amber, [[(x, y, z) for x, y, _ in SIGNAL] for z in (-0.06, -0.02)])
    for i in range(7):
        y = 0.785 + 0.028 * i
        m.box(plain('amber2', '#a85c10', 0.3), 0.012, 0.070, y - 0.0015, y + 0.0015, -0.018, -0.012)
    snapshot(f('head'), [m.build(sharp=30)], (-0.11, 0.866, 0), S.BACK, 0.48, 0.30, 1300, light='hall', dark=0.9)


# ---------------------------------------------------------------------------------------------------- the painter's

def paint(art):
    from traffic_paint import head_lamps, pane, side_windows, small_lamps, swatches, trims
    d = art.d
    side, over = art.pen('side'), art.pen('over')
    side.paint(), over.paint()
    swatches(art, rail='#8f9496', frame='#26272a', panel='#dcdfdf', steel='#5c5f62', amber=(0.36, 0.12, 0.012), red=(0.23, 0.008, 0.008))
    for n in ('wheel', 'twin'):
        art.pen(n).picture(art.picture(n), (R + 0.01, -R - 0.01, -R - 0.01, R + 0.01), gain=0.80)
    for i in range(3):
        art.pen(f'door{i}').paint(rect(-1, -1, 1, 1)), art.pen(f'brow{i}').paint(rect(-1, -1, 1, 1))
    art.ground(0.22, 1.0, door=1.086, brow=1.075)
    trims(art, ('lip', 'mouth', 'slot', 'blind', 'cowl'))

    # ---- the side: the door over the wheel, the wall behind it
    side.gap(bend([(2.800, 1.260, 0), (2.700, 1.000, 0.10), (2.640, 0.880, 0.05), (1.690, 0.880, 0.03), (1.655, 0.920, 0.05), (1.655, 2.085, 0.05), (2.440, 2.090, 0.06), (2.565, 2.020, 0.08), (2.805, 1.320, 0)]))
    side.gap(bend([(2.920, 1.240, 0), (2.905, 1.010, 0.05), (2.900, 0.700, 0)]), 0.004), side.gap(bend([(3.200, 0.690, 0), (2.560, 0.690, 0.05), (2.470, 0.600, 0)]), 0.005)
    side.shadow(rect(1.735, 1.180, 1.905, 1.232, 0.02), 0.50, 0.004)
    side_windows(side, ['pane'], art.picture('cabin_left'), cabin_frame('left', **CABIN), top=1.90, posts=([(2.545, 1.2), (2.565, 1.2), (2.565, 2.2), (2.545, 2.2)],))

    # ---- the front, the roof, the wall behind
    s = lambda y, end='front', x=0.0: float(d.body.s_at(x, y, end))
    at, to = d.body.c.mark, art.facing('over')
    level = lambda pen, x, y, w, colour, k=1.0, a=0.0: pen.line(d.face([(-x, y), (0, y), (x, y), (0, y + 1e-5)], 'front')[:int(2 * np.ceil(x / 0.04)) + 1], w, colour, a, k)
    over.gap(d.face([(-0.700, 0.720, 0.03), (0.700, 0.720, 0.03), (0.735, 1.205, 0.05), (-0.735, 1.205, 0.05)], 'front'), closed=True)      # the flap in front
    level(over, 0.83, 0.690, 0.007, 0.006)
    for r in d.outline_of('slot'):
        for y in (0.795, 0.830, 0.865):
            level(over, 0.44, y, 0.010, 0.035)
        over.line(r, 0.006, 0.004, closed=True)
    for r in d.outline_of('mouth'):
        for y in (0.500, 0.530, 0.560):
            level(over, 0.43, y, 0.008, 0.030)
    for r in d.outline_of('blind'):
        over.fill(r, 0.020), over.line(r, 0.006, 0.005, closed=True)
    pane(over, d.outline_of('screen')[0], art.picture('cabin_front'), cabin_frame('front', **CABIN), to, gain=0.11, rim=0.030, seal=0.010, soft=0.003)
    for m in (-1, 1):
        over.gap([(m * 0.690, at[6] + 0.05), (m * 0.690, at[8] - 0.05)], 0.010)
    # ---- the lamps
    bowl = lambda k: [(-0.140 + x * k, 0.852 + y * k, 0.02 * k) for x, y in ((-0.130, -0.085), (0.120, -0.085), (0.120, 0.105), (0.020, 0.105), (-0.130, 0.040))]
    head_lamps(art, art.picture('head'), (-0.35, 0.716, 0.13, 1.016), [(bowl(1.0), 0.30, 0.008), (bowl(0.55), 1.0, 0.014)])
    small_lamps(art)
    small(art)


def small(art):
    from traffic_paint import number_plate
    # the plate says who drives: a haulier's is green, the others' are white
    number_plate(art.pen('plate0'), '朧', '100', 'あ', '26-07', ground='#0f5a33', ink='#eef0ea')
    number_plate(art.pen('plate1'), '朧', '100', 'さ', '・5 13'), number_plate(art.pen('plate2'), '朧', '130', 'す', '87-87')
    navy, leaf, pink = '#1d2c5a', '#2f6b3f', '#c9506e'

    def flower(p, x, y, r):
        for i in range(5):
            a = 2 * np.pi * (i / 5 + 0.05)
            p.fill(disc(x + 0.60 * r * np.cos(a), y + 0.60 * r * np.sin(a), 0.42 * r, 20), pink)
        p.fill(disc(x, y, 0.26 * r, 16), '#e9c14a')

    for i in range(3):
        door, brow = art.pen(f'door{i}'), art.pen(f'brow{i}')
        if i == 0:
            door.text(FIRM, (0, 0.018), 0.110, navy, 'Black', gap=0.10), door.text('MUTEKI UNYU', (0, -0.066), 0.032, navy, 'Medium', gap=0.14)
            brow.text(FIRM, (0, 0), 0.098, navy, 'Black', gap=0.16)
        elif i == 2:
            flower(door, -0.255, 0.004, 0.062), door.text('はなの木', (0.065, 0.004), 0.096, leaf, 'Bold', gap=0.06)
        # ---- the box: sheets of aluminium, painted, in a frame of drawn aluminium; the lettering
        for name, half in ((f'box{i}', 2.195), (f'gate{i}', W)):
            p, rail = art.pen(name), '#a3a8aa'
            p.fill(rect(-3, 0, 3, 4), ('#e3e6e5', '#d9dcdc', '#e6e7e2')[i])
            wide = 2 * half
            if half > 1:
                # rivets along the sheets' joints
                for x in np.arange(-half + 0.62, half - 0.3, 0.62):
                    p.line([(x, Y0), (x, Y1)], 0.004, 0.36, k=0.6), p.shade(p.mask(p.ribbon([(x, Y0), (x, Y1)], 0.020), 0.006), 0.05)
            for y0, y1 in ((Y0, Y0 + 0.085), (Y1 - 0.075, Y1)):
                p.fill(rect(-half, y0, half, y1), rail), p.line([(-half, y0 + 0.028), (half, y0 + 0.028)], 0.005, 0.16), p.line([(-half, y1 if y0 < 1.5 else y0), (half, y1 if y0 < 1.5 else y0)], 0.006, 0.08, k=0.8)
            for m in (-1, 1):
                x = m * (half - 0.0275)
                p.fill(rect(x - 0.0275, Y0, x + 0.0275, Y1), rail), p.line([(m * (half - 0.055), Y0), (m * (half - 0.055), Y1)], 0.006, 0.08, k=0.8)
            p.shade(p.mask([rect(-3, Y0 - 0.1, 3, Y0 + 0.16)], 0.10), 0.22)          # what the road throws up
            if half > 1:
                if i == 0:
                    p.fill(rect(-half + 0.055, 1.235, half - 0.055, 1.335), navy), p.fill(rect(-half + 0.055, 1.185, half - 0.055, 1.212), '#8fb0d4')
                    p.text(FIRM, (0, 1.985), 0.560, navy, 'Black', gap=0.14), p.text('MUTEKI UNYU', (0, 1.530), 0.150, navy, 'Medium', gap=0.20)
                elif i == 2:
                    p.fill(bend_band(half - 0.055), '#bcd6b0')
                    for x, y, r in ((-1.62, 1.95, 0.26), (-1.30, 1.55, 0.15), (1.72, 1.62, 0.20), (1.46, 1.98, 0.12)):
                        flower(p, x, y, r)
                    p.text('生花 はなの木', (0.06, 1.935), 0.330, leaf, 'Bold', gap=0.05), p.text('花束・鉢植え・お届け', (0.06, 1.560), 0.150, leaf, 'Medium', gap=0.05)
            else:
                # two doors: the joint, the rods that lock them, the hinges
                p.gap([(0, Y0 + 0.085), (0, Y1 - 0.075)], 0.008)
                for m in (-1, 1):
                    p.shade(p.mask(p.ribbon([(m * 0.115, Y0 + 0.05), (m * 0.115, Y1 - 0.03)], 0.060), 0.008), 0.18)
                    for y in (Y0 + 0.24, 1.90, Y1 - 0.26):
                        p.fill(rect(m * (W - 0.030) - 0.055, y - 0.045, m * (W - 0.030) + 0.055, y + 0.045, 0.01), '#8d9294'), p.line([(m * (W - 0.030) - 0.055, y), (m * (W - 0.030) + 0.055, y)], 0.006, 0.12)
                if i == 0:
                    p.text(FIRM, (0, 2.390), 0.290, navy, 'Black', gap=0.10), p.fill(rect(-half + 0.055, 1.235, half - 0.055, 1.335), navy), p.fill(rect(-half + 0.055, 1.185, half - 0.055, 1.212), '#8fb0d4')
                    p.gap([(0, 1.18), (0, 1.34)], 0.008)
                elif i == 2:
                    p.text('はなの木', (0.130, 2.400), 0.250, leaf, 'Bold', gap=0.08), flower(p, -0.640, 2.400, 0.14)
    # ---- the lamps behind, as one box a side: brake and tail, indicator, reversing lamp (from the outer end inwards: the indicator first)
    p = art.pen('cluster')
    p.fill(rect(-1, -1, 1, 1), 0.012)
    for x0, x1, c, a in ((-0.162, -0.060, (0.40, 0.13, 0.012), 1.0), (-0.052, 0.082, (0.24, 0.008, 0.010), 0.75), (0.090, 0.162, (0.40, 0.40, 0.41), 0.0)):
        box = rect(x0, -0.050, x1, 0.050, 0.008)
        p.fill(box, c, a)
        for y in np.arange(-0.036, 0.040, 0.012):
            p.shade(p.mask([rect(x0, y - 0.0012, x1, y + 0.0012)], 0.0006), 0.30)
    p.burn(disc(0.015, 0, 0.034), 1.0, 0.012)


def bend_band(x):
    """a wave along the foot of the florist's box"""
    top = [(-x + 2 * x * k / 40, 1.245 + 0.05 * np.sin(2 * np.pi * k / 40)) for k in range(41)]
    return np.array([(-x, Y0 + 0.085), (x, Y0 + 0.085), *top[::-1]])


# ---------------------------------------------------------------------------------------------------- the parts

def parts(k):
    from traffic_kit import M, rounded
    d, b = k.d, k.d.body
    s = lambda x, y, end='front': float(b.s_at(x, y, end))
    k.shell(most=0.40, rows=[(0.60, 0.905, 0.30), (0.930, 1.215, 0.34), (1.255, 1.60, 0.34)])
    k.wheel(FRONT, 0.800, R, 0.195, RIM), k.wheel(REAR, 0.905, R, 0.195, RIM, dish=0.075, sheet='twin', twin=0.232)
    k.housings(0.46), k.lips()
    dark, frame, steel, rail, panel, rubber = (k.skin('matte', n) for n in ('dark', 'frame', 'steel', 'rail', 'panel', 'rubber'))
    m = M('floor')
    # under the cab: behind the bumper, before and behind the wheel
    w = 0.80
    m.quad(dark, [(-w, 0.392, 2.45), (w, 0.392, 2.45), (w - 0.03, 0.392, 2.99), (-w + 0.03, 0.392, 2.99)]), m.quad(dark, [(-0.46, 0.392, 2.45), (0.46, 0.392, 2.45), (0.46, 0.86, 2.45), (-0.46, 0.86, 2.45)])
    m.quad(dark, [(-w, 0.830, 1.455), (w, 0.830, 1.455), (w, 0.830, 2.45), (-w, 0.830, 2.45)])
    # ---- the frame, from the cab to the tail; what hangs on it
    for x in (-0.36, 0.36):
        m.box(frame, x - 0.035, x + 0.035, 0.600, 0.800, -3.00, 2.40)
    for z in (-2.85, -0.35, 0.95):
        m.box(frame, -0.36, 0.36, 0.640, 0.760, z - 0.04, z + 0.04)
    m.cyl(frame, (-0.43, R, REAR), (0.43, R, REAR), 0.075, seg=8, caps=(False, False)), m.cyl(frame, (0, R, REAR - 0.14), (0, R, REAR + 0.14), 0.165, seg=10)
    m.cyl(frame, (0, R + 0.02, REAR + 0.14), (0, 0.62, 1.40), 0.045, seg=6, caps=(False, False))
    m.box(frame, -0.55, 0.55, 0.300, 0.400, FRONT - 0.05, FRONT + 0.05)
    for z0 in np.arange(-2.72, 1.2, 0.56):
        m.box(steel, -W + 0.04, W - 0.04, 0.850, 0.925, z0 - 0.035, z0 + 0.035)          # the joists under the floor
    m.box(steel, 0.44, 0.86, 0.420, 0.780, 0.32, 1.02, bevel=0.05, seg=1)                 # the tank on the left, tools and battery on the right
    m.box(frame, -0.86, -0.44, 0.450, 0.780, 0.52, 1.02), m.cyl(frame, (-0.62, 0.52, 0.42), (-0.62, 0.52, -0.38), 0.115, seg=8)
    m.box(frame, -0.80, -0.62, 0.84, 2.02, 1.352, 1.424)                                 # the engine's air comes down behind the cab
    k.take(m, sharp=40)
    # the guard rails between the axles
    m = M('guards')
    for y in (0.485, 0.690):
        m.box(rail, 0.885, 0.910, y - 0.050, y + 0.050, -0.800, 0.300 if y < 0.6 else 1.300)
    for z in (-0.70, 0.22):
        m.box(frame, 0.862, 0.885, 0.440, 0.900, z - 0.025, z + 0.025)
    # mudguards over the twin tyres, flaps behind them
    arc = lambda r, x: [(x, R + r * math.sin(a), REAR + r * math.cos(a)) for a in np.linspace(math.radians(18), math.radians(162), 9)]
    m.loft(dark, [arc(0.435, 0.930), arc(0.435, 0.470)], close=False, cap0=False, cap1=False), m.loft(dark, [arc(0.435, 0.930), arc(0.410, 0.930)], close=False, cap0=False, cap1=False)
    m.quad(dark, [(0.475, 0.200, REAR - 0.500), (0.925, 0.200, REAR - 0.500), (0.925, 0.780, REAR - 0.440), (0.475, 0.780, REAR - 0.440)])
    k.take(m, sharp=40, mirror=True)
    # ---- the box
    m = M('box')
    mid = (Z0 + Z1) / 2
    wall = k.skin('matte', 'box0', (0.35, 0, 0), plane=lambda x, y, z: (np.where(x > 0, mid - z, z - mid), y))
    gate = k.skin('matte', 'gate0', (0.35, 0, 0), plane=lambda x, y, z: (-x, y))
    e = 0.022
    m.quad(wall, [(W, Y0, Z0 + e), (W, Y0, Z1 - e), (W, Y1 - e, Z1 - e), (W, Y1 - e, Z0 + e)]), m.quad(wall, [(-W, Y0, Z1 - e), (-W, Y0, Z0 + e), (-W, Y1 - e, Z0 + e), (-W, Y1 - e, Z1 - e)])
    m.quad(gate, [(W - e, Y0, Z0), (-W + e, Y0, Z0), (-W + e, Y1 - e, Z0), (W - e, Y1 - e, Z0)][::-1])
    k.take(m, sharp=20)
    m = M('frame')
    # its rounded edges, the front and the roof
    for x in (-1, 1):
        for z, n in ((Z0, -1), (Z1, 1)):
            m.quad(rail, [(x * W, Y0, z - n * e), (x * (W - e), Y0, z), (x * (W - e), Y1 - e, z), (x * W, Y1 - e, z - n * e)])
        m.quad(rail, [(x * W, Y1 - e, Z0 + e), (x * W, Y1 - e, Z1 - e), (x * (W - e), Y1, Z1 - e), (x * (W - e), Y1, Z0 + e)])
    for z, n in ((Z0, -1), (Z1, 1)):
        m.quad(rail, [(-W + e, Y1 - e, z), (W - e, Y1 - e, z), (W - e, Y1, z - n * e), (-W + e, Y1, z - n * e)])
        for x in (-1, 1):
            m.loft(rail, [[(x * W, Y1 - e, z - n * e), (x * (W - e), Y1 - e, z), (x * (W - e), Y1, z - n * e)]], cap1=False)
    m.quad(panel, [(-W + e, Y0, Z1), (W - e, Y0, Z1), (W - e, Y1 - e, Z1), (-W + e, Y1 - e, Z1)]), m.quad(panel, [(-W + e, Y1, Z0 + e), (W - e, Y1, Z0 + e), (W - e, Y1, Z1 - e), (-W + e, Y1, Z1 - e)])
    m.quad(steel, [(-W, Y0, Z0), (W, Y0, Z0), (W, Y0, Z1), (-W, Y0, Z1)])
    k.take(m, sharp=60)
    # what locks the doors
    m = M('rods')
    m.cyl(rail, (0.115, Y0 - 0.02, Z0 - 0.022), (0.115, Y1 - 0.03, Z0 - 0.022), 0.013, seg=6), m.box(rail, 0.070, 0.300, 1.335, 1.365, Z0 - 0.045, Z0 - 0.022)
    for y in (Y0 + 0.05, 1.42, Y1 - 0.09):
        m.box(rail, 0.080, 0.150, y - 0.03, y + 0.03, Z0 - 0.034, Z0)
    k.take(m, sharp=40, mirror=True)
    # ---- the tail: a beam with the lamps, the bar under it, the plate
    m = M('tail')
    m.box(frame, -0.900, 0.900, 0.640, 0.800, Z0 + 0.02, Z0 + 0.09)
    m.box(rail, -0.880, 0.880, 0.430, 0.530, Z0 + 0.03, Z0 + 0.09), m.box(frame, -0.40, -0.34, 0.50, 0.66, Z0 + 0.09, Z0 + 0.15), m.box(frame, 0.34, 0.40, 0.50, 0.66, Z0 + 0.09, Z0 + 0.15)
    k.take(m, sharp=40)
    zl = Z0 - 0.022
    for name, shine, x0, x1 in (('indicator', BLINK, 0.780, 0.900), ('red', STEADY, 0.644, 0.780), ('white', UNLIT, 0.560, 0.644)):
        m = M(name)
        lens = k.skin('lamp', 'cluster', shine, plane=lambda x, y, z: (0.730 - np.abs(x), y - 0.720))
        m.quad(lens, [(x1, 0.662, zl), (x0, 0.662, zl), (x0, 0.778, zl), (x1, 0.778, zl)][::-1])
        k.take(m, mirror=True)
    m = M('cases')
    m.loft(dark, [[(x, y, z) for x, y in ((0.560, 0.662), (0.900, 0.662), (0.900, 0.778), (0.560, 0.778))] for z in (zl, Z0 + 0.02)], cap0=False, cap1=False)
    k.take(m, sharp=40, mirror=True)
    m = M('reflectors')
    m.quad(k.skin('lamp', 'red', UNLIT), [(0.82, 0.555, Z0 + 0.028), (0.70, 0.555, Z0 + 0.028), (0.70, 0.600, Z0 + 0.028), (0.82, 0.600, Z0 + 0.028)][::-1])
    k.take(m, mirror=True)
    # amber reflectors along the box
    m = M('markers')
    amber = k.skin('lamp', 'amber', UNLIT)
    for z in (0.95, -0.45, -2.55):
        m.box(amber, W - 0.002, W + 0.014, Y0 - 0.062, Y0 - 0.026, z - 0.045, z + 0.045)
    k.take(m, mirror=True)
    # ---- plates, handles, wipers, mirrors
    k.plate(tuple(k.on('over', 0.0, s(0, 0.530), 0.012)), (0, 0, 1), 'plate0'), k.plate((-0.20, 0.730, Z0 + 0.018), (0, 0, -1), 'plate0')
    k.handles([(1.820, 1.206)], long=0.165)
    low, high = s(0, 1.262), s(0, 1.330)
    k.wiper((0.08, low), (-0.26, high - 0.01), (-0.62, high + 0.01)), k.wiper((0.64, low), (0.32, high - 0.01), (-0.04, high + 0.01))
    m = M('arms')
    for y in (1.30, 1.99):
        p = b.side(np.array([2.75 if y < 1.5 else 2.60]), np.array([y]))[0]
        m.tube(dark, [(p[0] - 0.01, y, p[2]), (1.000, y - 0.02, 2.900), (1.010, y - (0.02 if y < 1.5 else 0.10), 2.915)], 0.012, seg=5)
    m.cyl(dark, (1.010, 1.28, 2.915), (1.010, 1.90, 2.915), 0.012, seg=5, caps=(False, False))
    k.take(m, sharp=60, mirror=True)
    for y, h in ((1.640, 0.330), (1.375, 0.150)):
        k.glass((1.020, y, 2.905), (0.190, h, 0.070), (1.010, y, 2.900), turn=0.08, sheet='dark', finish='matte')
    # the round one over the kerb-side corner in front
    m = M('under')
    q = k.on('over', 0.640, s(0.640, 1.985), 0.0)
    m.tube(dark, [tuple(q), (0.700, 1.960, 3.050), (0.720, 1.900, 3.110)], 0.010, seg=5)
    m.lathe(dark, [(0.010, 1.905), (0.085, 1.880), (0.092, 1.855)], seg=14, cx=0.720, cz=3.110, caps=(True, False)), m.lathe(k.skin('gloss', 'mirror'), [(0.001, 1.858), (0.088, 1.856)], seg=14, cx=0.720, cz=3.110, caps=(False, False))
    k.take(m, sharp=50)


if __name__ == '__main__':
    import traffic_kit
    traffic_kit.run(sys.modules['__main__'])

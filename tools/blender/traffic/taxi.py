"""
A Tokyo taxi of today's kind: a short, tall hatchback in deep indigo, 4.40 × 1.695 × 1.75 m on a wheelbase of 2.75 m,
185/60 R 15; mirrors on the front wings, a lamp on the roof, the display behind the windscreen on the kerb's side. The
firm (宵待交通) is invented.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from traffic_shape import *  # noqa: E402,F403

NAME, LENGTH = 'taxi', 4.4
PAINTS = ['#181a30']
VARIANTS = [('plate0', 'plate1', 4, 0), ('lamp0', 'lamp1', 2, 2), ('sign0', 'sign1', 2, 1)]
FRONT, REAR, R, RIM = 1.40, -1.35, 0.30, 0.195
CABIN = dict(half=0.72, floor=0.30, roof=1.61, z0=-1.86, z1=1.06)
FIRM = '宵待交通'
HEAD, TAIL = [(-0.34, 0.700, 0.03), (0.13, 0.745, 0.05), (0.225, 0.835, 0.02), (0.0, 0.838, 0.2), (-0.34, 0.808, 0.02)], [(-0.075, 0.760, 0.03), (0.085, 0.760, 0.03), (0.070, 1.115, 0.035), (-0.080, 1.115, 0.035)]
SIGNAL = [(0.085, 0.766, 0.006), (0.150, 0.781, 0.010), (0.205, 0.826, 0.006), (0.085, 0.829, 0.006)]
TURN = [(-0.079, 1.018, 0.004), (0.074, 1.018, 0.004), (0.073, 1.060, 0.004), (-0.080, 1.060, 0.004)]
HEADS, TAILS = [[0.64, 0.772, 2.08], [-0.64, 0.772, 2.08]], [[0.775, 0.93, -2.08], [-0.775, 0.93, -2.08]]
EXTRAS = {'glare': HEADS + TAILS, 'headlights': HEADS, 'taillights': TAILS}


def design():
    outline = [
        (2.135, 0.185, 0, 0.13, 0.13), (2.20, 0.40, 0.25, 0.15, 0.15), (2.196, 0.62, 0.4, 0.15, 0.155), (2.135, 0.868, 0.20, 0.12, 0.12), (1.88, 0.980, 0.6, 0.07, 0.10), (1.24, 1.085, 0.05, 0.05, 0.08),
        (0.52, 1.640, 0.35, 0.07, 0.065), (-0.30, 1.752, 3, 0.035, 0.075), (-1.65, 1.722, 2, 0.035, 0.075), (-2.05, 1.655, 0.09, 0.045, 0.075), (-2.118, 1.13, 0.5, 0.05, 0.09),
        (-2.150, 0.735, 0.12, 0.06, 0.10), (-2.200, 0.640, 0.10, 0.07, 0.11), (-2.196, 0.40, 0.2, 0.08, 0.13), (-2.13, 0.20, 0, 0.07, 0.11),
    ]
    plan = Profile([(-2.3, 0.80), (-1.6, 0.838, 2), (0, 0.8475, 9), (1.3, 0.843, 2), (2.3, 0.79)])
    # (a shoulder under the windows, a shallow hollow in the doors, a second edge over the sills: what the light plays on)
    sect = Profile([(0.0, 0.10), (0.27, 0.030, 0.05), (0.405, 0.001, 0.05), (0.47, 0.0, 0.05), (0.60, 0.011, 0.25), (0.80, 0.008, 0.15), (0.905, 0.0, 0.035), (0.955, 0.006, 0.03), (1.0, 0.019, 0.06), (1.72, 0.135, 1.5), (2.0, 0.20)], soft=0.012)
    body = Body(outline, plan, sect, flares=[(FRONT, R, 0.36, 0.012, 0.10), (REAR, R, 0.36, 0.012, 0.10)])
    at, y0 = body.c.mark, 700
    sheets = {
        'side': Sheet(4, 4, 1016, 344, (-2.26, 2.26), (0.13, 1.66)),
        'over': Sheet(4, 354, 1016, 340, shares([(0.0, 300), (at[3] + 0.08, 110), (at[5] - 0.05, 170), (at[6] + 0.25, 60), (at[9] - 0.15, 290), (body.length, None)]), (-0.80, 0.80), True),
        'wheel': Sheet(4, y0, 240, 240, (-0.302, 0.302), (-0.302, 0.302)),
        **{f'plate{i}': Sheet(252, y0 + 64 * i, 124, 62, (-0.165, 0.165), (-0.0825, 0.0825)) for i in range(4)},
        **{f'lamp{i}': Sheet(384, y0 + 72 * i, 160, 66, (-0.20, 0.20), (0.0, 0.15)) for i in range(2)},
        **{f'sign{i}': Sheet(384, y0 + 150 + 72 * i, 160, 66, (-0.10, 0.10), (-0.042, 0.042)) for i in range(2)},
        'door': Sheet(552, y0, 220, 48, (-0.36, 0.36), (-0.0785, 0.0785)), 'number': Sheet(552, y0 + 54, 100, 40, (-0.10, 0.10), (-0.04, 0.04)), 'smoke': Sheet(660, y0 + 54, 64, 64, (-0.05, 0.05), (-0.05, 0.05)),
        **{n: Sheet(552 + 20 * i, y0 + 130, 14, 14, (0, 1), (0, 1)) for i, n in enumerate(('body', 'dark', 'rubber', 'chrome', 'mirror', 'grey', 'white'))},
    }
    d = Design(NAME, body, (1024, 1024), sheets, sill=0.2, arches=[(FRONT, R, 0.345), (REAR, R, 0.345)])
    s = lambda x, y, end='front': float(body.s_at(x, y, end))
    # ---- trim: the lip of the front bumper, the sills, the lower half of the rear bumper
    d.add('lip', 'over', d.face([(-1, 0.1), (1, 0.1), (1, 0.243), (0.5, 0.243, 0.05), (0.46, 0.262, 0.05), (-0.46, 0.262, 0.05), (-0.5, 0.243, 0.05), (-1, 0.243)], 'front'), 'matte')
    d.add('lip', 'side', [(2.4, 0.1), (2.4, 0.243), (1.6, 0.243), (1.6, 0.1)], 'matte')
    d.add('sill', 'side', [(1.2, 0.1), (1.2, 0.262), (-1.2, 0.262), (-1.2, 0.1)], 'matte')
    d.add('skirt', 'over', d.face([(-1, 0.1), (1, 0.1), (1, 0.345), (-1, 0.345)], 'rear'), 'matte')
    d.add('skirt', 'side', [(-2.5, 0.1), (-1.5, 0.1), (-1.5, 0.345), (-2.5, 0.345)], 'matte')
    d.add('grille', 'over', d.face([(-0.50, 0.268, 0.03), (0.50, 0.268, 0.03), (0.44, 0.565, 0.04), (-0.44, 0.565, 0.04)], 'front'), 'matte')
    d.add('band', 'over', d.face([(-0.417, 0.706, 0.015), (0.417, 0.706, 0.015), (0.417, 0.806, 0.015), (-0.417, 0.806, 0.015)], 'front'), 'gloss')
    # ---- glass
    d.add('dlo', 'side', dense(round_poly([(1.115, 1.045, 0.015), (0.50, 1.520, 0.12), (0.12, 1.612, 0.6), (-1.60, 1.598, 0.3), (-1.84, 1.52, 0.10), (-1.90, 1.075, 0.06)], 4), 0.12), 'gloss')
    d.add('screen', 'over', dense(round_poly([(-0.690, s(0.66, 1.105), 0.04), (-0.620, s(0.58, 1.612), 0.05), (0.0, s(0.0, 1.650), 3), (0.620, s(0.58, 1.612), 0.05), (0.690, s(0.66, 1.105), 0.04), (0, s(0, 1.098), 5)], 4), 0.10), 'gloss')
    d.add('rear', 'over', d.face([(-0.635, 1.115, 0.05), (0.635, 1.115, 0.05), (0.580, 1.585, 0.05), (-0.580, 1.585, 0.05)], 'rear'), 'gloss')
    # ---- lamps
    d.add_corner('head', HEAD, 'front', 'lamp'), d.add_corner('signal', SIGNAL, 'front', 'lamp', BLINK)
    d.add_corner('tail', TAIL, 'rear', 'lamp'), d.add_corner('turn', TURN, 'rear', 'lamp', BLINK)
    d.add('stop', 'over', d.face([(-0.13, 1.545), (0.13, 1.545), (0.13, 1.567), (-0.13, 1.567)], 'rear'), 'lamp', BRAKE)
    d.add('blinker', 'side', rect(1.655, 0.862, 1.735, 0.887, 0.01), 'lamp', BLINK)
    for m in (1, -1):
        d.add('reflector', 'over', d.face([(m * 0.56, 0.455), (m * 0.68, 0.455), (m * 0.68, 0.485), (m * 0.56, 0.485)][::m], 'rear'), 'lamp', UNLIT)
    # ---- lettering; the display behind the windscreen, on the kerb's side
    d.letter('door', (0.09, 0.61, 0.81, 0.767)), d.letter('number', (-1.72, 0.925, -1.52, 1.005)), d.letter('smoke', (-0.34, 1.085, -0.24, 1.185), finish='gloss')
    x0, y1 = 0.50, s(0.5, 1.215)
    d.add('sign', 'over', rect(x0 - 0.095, y1 - 0.055, x0 + 0.095, y1 + 0.055), 'gloss', ALWAYS, ('sign0', lambda a, t, _: (a - x0, (t - y1) * 0.72)))
    return d


# ---------------------------------------------------------------------------------------------------- pictures

def pictures(work):
    import traffic_scenes as S
    from traffic_kit import M, move, plain, rot_x, snapshot
    f = lambda n: os.path.join(work, n + '.png')

    def cover(m):
        silver, shade = plain('silver', '#9da0a4', 0.35), plain('shade', '#4a4c4f', 0.5)
        S.lip(m, silver, RIM)
        m.lathe(shade, [(0.05, -0.034), (RIM - 0.014, -0.030)], seg=64, caps=(False, False))
        S.spokes(m, silver, 9, [(0.040, 0.026, -0.018, 0.03), (0.095, 0.034, -0.010, 0.03), (0.150, 0.050, -0.007, 0.025), (0.183, 0.060, -0.008, 0.02)], twist=0.16)
        m.lathe(silver, [(0.001, -0.004), (0.030, -0.005), (0.040, -0.010), (0.046, -0.03)], seg=48, caps=(False, False))
        m.lathe(shade, [(0.027, -0.004), (0.029, -0.0035), (0.031, -0.004)], seg=48, caps=(False, False))
        m.cyl(shade, (0.168, -0.05, 0.02), (0.168, 0.004, 0.02), 0.004, seg=10)
    S.wheel_picture(f('wheel'), R, RIM, cover)

    c = S.Cabin(**CABIN, belt=1.04, screen=0.66, tail=-1.80, pillars=[(-0.06, -0.10, 0.10), (-1.08, -1.12, 0.11)], top=0.60, back_belt=1.12)
    m = c.things
    cloth, metal, white, black, dash = plain('cloth', '#33343a', 0.95), plain('metal', '#777777', 0.4), plain('linen', '#e4e3dc', 0.9), plain('black', '#141416', 0.6), plain('dash', '#2a2a2d', 0.8)
    for x in (-0.36, 0.36):
        S.seat(m, cloth, metal, x, 0.12, y=0.66, high=0.62)
    S.bench(m, cloth, metal, -1.00, y=0.68, w=1.24, high=0.58, cover=white)
    m.box(white, -0.62, 0.62, 1.02, 1.26, -1.30, -1.10, bevel=0.03)
    m.loft(dash, [[(x, y, z) for z, y in ((1.10, 0.75), (1.10, 1.035), (0.98, 1.05), (0.84, 1.01), (0.82, 0.86), (0.90, 0.66))] for x in (-0.71, 0.71)])
    m.box(dash, -0.53, -0.19, 1.00, 1.105, 0.84, 1.02, bevel=0.035)
    m.box(black, -0.10, 0.13, 1.00, 1.15, 0.86, 0.90, bevel=0.01)
    m.box(black, 0.15, 0.30, 1.02, 1.09, 0.84, 0.92, bevel=0.01)
    m.box(black, 0.34, 0.56, 1.06, 1.16, 1.02, 1.05, bevel=0.008)
    m.box(black, 0.22, 0.50, 1.10, 1.28, -0.02, 0.0, bevel=0.01)       # the screen for who sits behind
    S.helm(m, black, -0.36, 0.98, 0.70)
    m.box(black, -0.13, 0.13, 1.49, 1.555, 0.60, 0.63, bevel=0.015)
    c.shots(lambda side: f(f'cabin_{side}'))

    # a head lamp, unrolled round the corner: x = along the body, from the middle of the car outwards
    m = M('lamp')
    black, chrome, clear, amber, milk = plain('in', '#0e0e10', 0.45), plain('chrome', '#d6d8dc', 0.10, 1.0), plain('lens', '#1b1e24', 0.02, coat=1.0), plain('amber', '#c86a10', 0.3), plain('milk', '#f2f2f0', 0.4)
    m.box(black, -0.42, 0.32, 0.62, 0.92, -0.09, -0.08)
    for x, r in ((-0.245, 0.043), (-0.125, 0.043)):
        with m.at(move(x, 0.768 + 0.06 * (x + 0.2), -0.005) @ rot_x(math.pi / 2)):
            if x < -0.2:
                m.lathe(chrome, [(0.006, -0.055), (0.020, -0.045), (0.034, -0.025), (r, 0.0), (r + 0.004, 0.002), (r + 0.005, -0.03)], seg=64, caps=(False, False))
                m.lathe(milk, [(0.001, -0.03), (0.005, -0.032), (0.006, -0.055)], seg=24, caps=(False, False))
            else:
                m.lathe(chrome, [(0.030, -0.02), (0.034, -0.004), (r, 0.0), (r + 0.004, 0.002), (r + 0.005, -0.03)], seg=64, caps=(False, False))
                m.lathe(clear, [(0.001, 0.004), (0.012, 0.002), (0.022, -0.004), (0.030, -0.016), (0.031, -0.03)], seg=48, caps=(False, False))
    for x in (-0.055, -0.02, 0.015, 0.05):
        with m.at(move(x, 0.785, -0.03) @ rot_x(math.pi / 2)):
            m.lathe(chrome, [(0.004, -0.02), (0.012, -0.012), (0.0165, 0.0)], seg=32, caps=(False, False))
    m.box(chrome, -0.36, 0.26, 0.835, 0.842, -0.08, -0.01)
    m.loft(milk, [[(x, y + dy, z) for dy, z in ((0, -0.03), (0.012, -0.03), (0.012, -0.012), (0, -0.012))] for x, y in ((-0.33, 0.713), (0.0, 0.744), (0.12, 0.758), (0.20, 0.815))])
    m.loft(amber, [[(x, y, z) for x, y, _ in SIGNAL] for z in (-0.07, -0.05)])
    snapshot(f('head'), [m.build(sharp=30)], (-0.05, 0.77, 0), S.BACK, 0.62, 0.20, 1400, light='hall', dark=0.9)

    # what lies behind the openings in the front: slats before the radiator, as seen from the front
    m = M('grille')
    black, grey = plain('slat', '#1d1d1f', 0.5), plain('cooler', '#2e2f31', 0.8)
    m.box(grey, -0.6, 0.6, 0.2, 0.6, -0.16, -0.15)
    for i in range(6):
        y = 0.285 + 0.052 * i
        m.box(black, -0.55, 0.55, y, y + 0.014, -0.05, 0.0, bevel=0.005)
    for x in (-0.25, 0.0, 0.25):
        m.box(black, x - 0.008, x + 0.008, 0.25, 0.6, -0.06, -0.012)
    snapshot(f('grille'), [m.build(sharp=30)], (0, 0.42, 0), S.BACK, 1.04, 0.34, 700)


# ---------------------------------------------------------------------------------------------------- the painter's

def paint(art):
    from traffic_paint import head_lamps, pane, side_windows, small_lamps, swatches, tail_lamps, trims
    d = art.d
    side, over = art.pen('side'), art.pen('over')
    side.paint(), over.paint()
    swatches(art)
    art.pen('wheel').picture(art.picture('wheel'), (R + 0.01, -R - 0.01, -R - 0.01, R + 0.01), gain=0.85)

    for n in ('door', 'number'):
        art.pen(n).paint(rect(-1, -1, 1, 1))
    art.ground(0.30, 0.95, door=0.6885, number=0.965)

    trims(art, ('lip', 'sill', 'skirt'))

    # ---- the side
    door = [(1.075, 1.02), (1.045, 0.94), (1.02, 0.62), (0.985, 0.44), (0.955, 0.285), (-0.045, 0.285), (-0.052, 0.62), (-0.062, 1.02)]
    side.gap(door)
    side.gap([(-0.045, 0.285), (-0.965, 0.285), (-0.985, 0.42), (-1.03, 0.58), (-1.105, 0.70), (-1.115, 1.02)])
    side.gap([(1.115, 1.045), (0.52, 1.545), (0.12, 1.645), (-1.10, 1.640), (-1.125, 1.02)], 0.0035)
    side.gap([(-1.115, 0.872), (-1.93, 0.862)], 0.012)                       # the rail of the sliding door
    side.line([(-1.13, 0.868), (-1.92, 0.858)], 0.003, 0.20, k=0.7)
    side.gap(bend([(2.02, 0.70, 0), (1.80, 0.615, 0.15), (1.711, 0.45, 0)]), 0.0035)             # bumper and wing
    side.gap(bend([(-2.085, 0.735, 0), (-1.80, 0.715, 0.15), (-1.661, 0.45, 0)]), 0.0035)
    for z in (0.10, -0.97):
        side.shadow(rect(z - 0.105, 0.905, z + 0.105, 0.955, 0.02), 0.55, 0.004)
        side.gap(rect(z - 0.105, 0.900, z + 0.105, 0.957, 0.025), 0.003, True, 0.5)
    # the glass: the black posts between the panes, and the cabin behind it
    side_windows(side, ['dlo'], art.picture('cabin_left'), cabin_frame('left', **CABIN), top=1.45, posts=(
        [(0.86, 1.0), (0.885, 1.0), (0.885, 1.7), (0.86, 1.7)], [(-0.005, 1.0), (-0.115, 1.0), (-0.125, 1.7), (-0.015, 1.7)], [(-1.06, 1.0), (-1.17, 1.0), (-1.185, 1.7), (-1.075, 1.7)]))

    # ---- the front, the roof, the back
    s = lambda y, end='front', x=0.0: float(d.body.s_at(x, y, end))
    edge = lambda at: float(d.body.seam(np.array([at]))[0, 0])
    at = d.body.c.mark
    top, cowl = at[3] + 0.03, at[5] - 0.02
    # the bonnet
    bonnet = bend([(0.62, cowl, 0), (0.665, cowl - 0.10, 0.2), (0.672, (top + cowl) / 2), (0.640, top + 0.10, 0.12), (0.45, top + 0.005, 0.3), (0.0, top - 0.02)])
    for m in (1, -1):
        over.gap(bonnet * [m, 1])
    over.fill([(-0.70, cowl), (0.70, cowl), (0.70, at[5] + 0.03), (-0.70, at[5] + 0.03)], 0.008)            # the well before the screen
    for m in (-1, 1):
        over.gap([(m * 0.592, at[6] + 0.10), (m * 0.600, at[8]), (m * 0.585, at[9] - 0.05)], 0.010)        # the roof's mouldings
    q = art.picture('grille')
    to = art.facing('over')
    for r in d.outline_of('grille'):
        over.fill(r, 0.004), over.picture(q, (-0.52, 0.25, 0.52, 0.59), r, to, gain=0.32), over.line(r, 0.012, 0.006, closed=True)
    for r in d.outline_of('band'):
        over.fill(r, 0.006, 1.0)
        for y in (0.735, 0.777):
            over.line(d.face([(-0.40, y), (0.0, y), (0.40, y), (0.0, y - 0.0001)], 'front')[:21], 0.010, 0.10, 1.0)
        over.line(r, 0.005, 0.003, 1.0, closed=True)
    # the windscreen: a black rim, the dashboard and the seats behind it
    scr = d.outline_of('screen')[0]
    pane(over, scr, art.picture('cabin_front'), cabin_frame('front', **CABIN), to, gain=0.11, rim=0.0375, seal=0.010, soft=0.003)
    pane(over, d.outline_of('rear')[0], art.picture('cabin_rear'), cabin_frame('rear', **CABIN), to, gain=0.08, rim=0.035, seal=0.009, soft=0.003)
    # the tailgate and the bumper under it
    gate = d.face([(-0.665, 0.70, 0.04), (0.665, 0.70, 0.04), (0.665, 1.10, 0.02), (0.63, 1.62, 0.05), (-0.63, 1.62, 0.05), (-0.665, 1.10, 0.02)], 'rear')
    over.gap(gate, closed=True)
    over.shadow(d.face([(-0.24, 0.775, 0.02), (0.24, 0.775, 0.02), (0.24, 0.985, 0.02), (-0.24, 0.985, 0.02)], 'rear'), 0.35, 0.012)
    over.fill(d.face([(-0.27, 0.985, 0.012), (0.27, 0.985, 0.012), (0.27, 1.018, 0.012), (-0.27, 1.018, 0.012)], 'rear'), 0.02)
    # the lamps: the projector burns, its neighbour a little, the strip under them; behind two columns of light, the reversing lamp
    # at the top, the indicator between
    head_lamps(art, art.picture('head'), (-0.36, 0.67, 0.26, 0.87), [
        (disc(-0.125, 0.7725, 0.036, 20), 1.0, 0.004), (disc(-0.245, 0.7653, 0.040, 20), 0.30, 0.004),
        ([(-0.33, 0.713), (0.0, 0.744), (0.12, 0.758), (0.20, 0.815), (0.195, 0.827), (0.11, 0.771), (0.0, 0.757), (-0.33, 0.726)], 0.55, 0.002)])
    tail_lamps(art, (0.10, 0.004, 0.006), 0.10, [
        *((-0.062, 0.795 + 0.024 * i, 0.066, 0.812 + 0.024 * i, (0.20, 0.006, 0.008), 0.55, 0.004) for i in range(9)),
        *((x, 0.795, x + 0.016, 1.004, (0.42, 0.02, 0.02), 1.0, 0.008) for x in (-0.040, 0.020)), (-0.062, 1.064, 0.058, 1.098, (0.30, 0.30, 0.31), 0.0, 0.008)])
    small_lamps(art)
    # (whoever stands behind the car reads from its left to its right)
    over.text(FIRM, (0.455, s(0.815, 'rear', 0.45)), 0.058, 0.80, 'Medium', gap=0.06, turn=np.pi), over.text('317', (-0.50, s(0.815, 'rear', 0.5)), 0.058, 0.80, 'Medium', gap=0.04, turn=np.pi)
    small(art)


def small(art):
    from traffic_paint import dots, number_plate
    for i, n in enumerate(('12-34', '58-06', '71-29', '30-47')):
        number_plate(art.pen(f'plate{i}'), '朧', ('500', '501', '500', '502')[i], 'あいうえ'[i], n, ground='#0f5a33', ink='#eef0ea')
    for i in range(2):
        # the lamp on the roof: lit while the taxi is free
        p = art.pen(f'lamp{i}')
        lit = i == 0
        p.fill(rect(-0.3, -0.1, 0.3, 0.3), (0.95, 0.90, 0.74) if lit else (0.42, 0.41, 0.37), 0.0 if lit else 1.0)
        p.shade(p.mask([rect(-0.3, -0.1, 0.3, 0.012)], 0.012), 0.5), p.shade(p.mask([rect(-0.3, 0.128, 0.3, 0.3)], 0.02), 0.35)
        p.text(FIRM[:2], (0.035, 0.068), 0.078, '#1c1a44', 'Black', a=0.0 if lit else 1.0, gap=0.08)
        p.fill(disc(-0.115, 0.068, 0.036), '#1c1a44', 0.0 if lit else 1.0), p.fill(disc(-0.100, 0.076, 0.029), (0.95, 0.90, 0.74) if lit else (0.42, 0.41, 0.37), 0.0 if lit else 1.0)
        # the display behind the windscreen: 空車 in red, 賃走 in green
        p = art.pen(f'sign{i}')
        p.fill(rect(-0.2, -0.1, 0.2, 0.1), 0.004, 1.0)
        dots(p, '空車' if lit else '賃走', (1.0, 0.05, 0.025) if lit else (0.08, 1.0, 0.18), (-0.088, -0.038, 0.088, 0.038))
    p = art.pen('door')
    p.text(FIRM, (0, 0.020), 0.088, 0.80, 'Medium', gap=0.12), p.text('YOIMACHI KOTSU', (0, -0.062), 0.028, 0.80, 'Medium', gap=0.12)
    art.pen('number').text('317', (0, 0), 0.066, 0.80, 'Medium', gap=0.06)
    p = art.pen('smoke')
    p.fill(rect(-1, -1, 1, 1), 0.75, 1.0), p.line(disc(0, 0.006, 0.034), 0.006, (0.6, 0.02, 0.02), 1.0, closed=True)
    p.line([(-0.014, 0.006), (0.016, 0.006)], 0.007, 0.03, 1.0), p.line([(-0.024, 0.030), (0.024, -0.018)], 0.006, (0.6, 0.02, 0.02), 1.0), p.text('禁煙車', (0, -0.039), 0.017, 0.03, 'Bold', a=1.0)


# ---------------------------------------------------------------------------------------------------- the parts

def parts(k):
    from traffic_kit import M, Vector, rounded
    d, b = k.d, k.d.body
    s = lambda x, y, end='front': float(b.s_at(x, y, end))
    k.shell(rows=[(0.405, 0.47, 0.34), (0.60, 0.80, 0.34), (0.905, 0.955, 0.34), (1.2, 1.4, 0.35)])
    k.wheel(FRONT, 0.775, R, 0.185, RIM), k.wheel(REAR, 0.775, R, 0.185, RIM)
    k.housings(0.50), k.lips(), k.under(0.225, 0.50)
    k.plate(tuple(k.on('over', 0.0, s(0, 0.47), 0.012)), (0, 0, 1), 'plate0')
    k.plate(tuple(k.on('over', 0.0, s(0, 0.872, 'rear'), 0.010)), (0, 0.05, -1), 'plate0')
    # mirrors on the wings, handles, wipers
    foot = k.on('side', 1.60, 0.962, 0.0)
    k.glass((0.800, 1.090, 1.585), (0.185, 0.120, 0.085), (foot.x - 0.02, foot.y - 0.01, foot.z), turn=0.10)
    k.handles([(0.10, 0.930), (-0.97, 0.930)])
    low, high = s(0, 1.115), s(0, 1.165)
    k.wiper((0.10, low - 0.03), (-0.19, high - 0.02), (-0.48, high - 0.005)), k.wiper((0.62, low - 0.03), (0.32, high - 0.02), (0.02, high - 0.005))
    k.rod([k.on('over', 0.02, s(0, 1.10, 'rear'), 0.012), k.on('over', -0.36, s(0, 1.155, 'rear'), 0.016)], 0.012, 0.014)
    # the lamp on the roof
    z0 = -0.10
    roof = lambda x, z: float(b.over(np.array([x]), np.array([float(np.interp(-z, -b.c.p[:, 0], b.c.s))]))[0, 1])
    y0 = roof(0.0, z0 - 0.07) + 0.004
    m = M('roof lamp')
    look = lambda q: k.skin('matte', 'lamp0', ALWAYS, plane=lambda x, y, z: (np.where(z > z0, x, -x), y - y0))
    face = look(0)
    ring = lambda w, t, y, r: [(x, y, z0 + z) for x, z in rounded(w, t, r, 2)]
    m.loft(k.skin('matte', 'dark'), [ring(0.34, 0.15, roof(0.17, z0 + 0.07) - 0.004, 0.04), ring(0.34, 0.15, y0 + 0.012, 0.04)], cap0=False, cap1=False)
    m.loft(face, [ring(0.385, 0.135, y0 + 0.012, 0.045), ring(0.385, 0.130, y0 + 0.075, 0.045), ring(0.360, 0.105, y0 + 0.118, 0.040), ring(0.310, 0.065, y0 + 0.132, 0.028)])
    k.take(m, sharp=60)
    # the exhaust, the aerial
    m = M('small')
    m.cyl(k.skin('matte', 'grey'), (-0.52, 0.235, -2.02), (-0.52, 0.225, -2.17), 0.024, seg=10, caps=(False, False))
    p = k.on('over', 0.0, float(np.interp(1.55, -b.c.p[:, 0], b.c.s)), 0.0)
    m.loft(k.skin('paint', 'body'), [[(x * w, p.y + h, p.z + z * t + c) for x, z in rounded(1, 1, 0.5, 2)] for w, t, h, c in ((0.07, 0.16, -0.004, 0), (0.05, 0.13, 0.012, -0.012), (0.012, 0.05, 0.045, -0.045))], cap0=False)
    k.take(m, sharp=60)


if __name__ == '__main__':
    import traffic_kit
    traffic_kit.run(sys.modules['__main__'])

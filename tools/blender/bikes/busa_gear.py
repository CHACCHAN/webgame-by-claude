"""The Hayabusa's running gear: wheels, brakes, fork, bars, the chain drive (running.py makes the parts; places read off photographs)."""
import math

import numpy as np

import cast as c
import fitkit as fk
import panelkit as pk
import running as R

BASE, RF, RR = 1.485, 0.300, 0.311
F = R.Front(BASE, RF, 24.2, 0.098, 0.105)
F.head = F.stem(F.at_y(0.88))
REAR = np.array([0.0, RR, -BASE / 2])
TYRE_F = R.Tyre(RF, 0.0600, 0.0365, 0.0445, (0.0, 0.5))
TYRE_R = R.Tyre(RR, 0.0950, 0.0460, 0.0762, (0.5, 1.0))
DISC_F, DISC_R = 0.0729, -0.1128
CHAIN_X, TEETH = 0.1050, 40
FRONT_SPROCKET, R_FRONT = (0.360, -0.080), 0.0435
# the right handlebar from two photographs, on both sides
BAR = (np.array([0.186, 0.941, 0.4015]), np.array([0.3300, 0.8770, 0.3385]))


def wheels(soup):
    TYRE_F.make(soup, 'spin_f')
    TYRE_R.make(soup, 'spin_r')
    star = R.spokes(3, ([0.03, 0.07, 0.11, 0.16, 0.20], [0.0310, 0.0270, 0.0245, 0.0260, 0.0330]), ([0.03, 0.09, 0.20], [0.0310, 0.0235, 0.0165]), 0.0, 0.176, phase=0.35)
    R.wheel(soup, 'spin_f', TYRE_F.rim, star, R.hub_of(0.128, 0.0285, ((0.0655, 0.0045, 0.0520), (-0.0655, 0.0045, 0.0520))))
    star = R.spokes(3, ([0.03, 0.07, 0.11, 0.16, 0.20], [0.0390, 0.0330, 0.0290, 0.0300, 0.0370]), ([0.03, 0.09, 0.20], [0.0440, 0.0350, 0.0230]), 0.0, 0.174, phase=0.9)
    R.wheel(soup, 'spin_r', TYRE_R.rim, star, R.hub_of(0.176, 0.0360, ((0.0760, 0.0090, 0.0760), (-0.0960, 0.0060, 0.0600))))


def discs(soup):
    for x, o in ((DISC_F, 1), (-DISC_F, -1)):
        R.friction_ring(soup, 'spin_f', x, 0.1245, 0.1600)
        R.carrier(soup, 'spin_f', x, 0.0200, 0.1165, 8, window=(0.0640, 0.1040), out=o, phase=0.2)
    R.friction_ring(soup, 'spin_r', DISC_R, 0.0870, 0.1200)
    R.carrier(soup, 'spin_r', DISC_R, 0.0260, 0.0850, 5, arm=0.020, window=(0.0560, 0.0760), out=-1, bobbins=False, mat='disc_edge', bolts=(5, 0.047))


def feet(soup):
    """the fork's lower castings: the axle clamp, the tube's socket, the brackets of the caliper and the mudguard"""
    a = F.leg(0.0)
    up, ahead = F.axis, F.ahead
    x = np.array([1.0, 0, 0])
    lug1, lug2 = np.array([0.1010, 0.428, 0.611]), np.array([0.1010, 0.355, 0.664])

    def f(P):
        d = c.pin(P, a - x * 0.019, a + x * 0.0145, 0.0268, 0.003)
        d = c.smin(d, c.pin(P, a + up * 0.018 - x * 0.002, a + up * 0.112 - x * 0.002, 0.0262, 0.0025), 0.014)
        for at, s in ((lug1, 0.104), (lug2, 0.052)):
            web = c.cone(P, F.leg(s) - x * 0.004, at - x * 0.003, 0.0120, 0.0095)
            d = c.smin(d, web, 0.012)
            d = c.smin(d, c.pin(P, at - x * 0.009, at + x * 0.007, 0.0130, 0.0016), 0.006)
        for at, s in ((np.array([0.112, 0.352, 0.7700]), 0.035),):
            d = c.smin(d, c.cone(P, F.leg(s), at, 0.0100, 0.0085), 0.012)
        # the pinch bolts' ear under the axle, split
        ear = c.block(P, a - up * 0.0275 + ahead * 0.004, (0.028, 0.026, 0.030), 0.004, np.stack([x, up, ahead]))
        d = c.smin(d, ear, 0.008)
        d = np.maximum(d, 0.0126 - np.hypot(*((P - a) @ np.stack([up, ahead], 1)).T))
        return np.maximum(d, 0.0009 - np.abs((P - a) @ ahead) - 9 * ((P - a) @ up > -0.012))

    c.cast(soup, 'fork_foot', f, a + (-0.045, -0.050, -0.165), a + (0.045, 0.145, 0.060), 0.0036, node='steer', group='fork', both=True, name='fork foot')
    add = lambda m, p: soup.add(m, p, node='steer', group='fork', both=True)
    add('axle', pk.lathe([(0.0168, 0.0), (0.0168, 0.0060), (0.0152, 0.0078), (0.0104, 0.0078)], a + x * 0.0135, x, 24))
    e1, e2 = up, ahead
    t = np.arange(6) * math.pi / 3
    inner = np.stack([np.cos(t), np.sin(t)], 1) * 0.0104
    A = a + x * 0.0213 + inner[:, :1] * e1 + inner[:, 1:] * e2
    add('axle', pk.loft([A, A - x * 0.012], deg=20, flip=False))
    add('hole', pk.polygon(A - x * 0.0118, x))
    for k in (-0.012, 0.012):
        add('bolt', R.button(a - up * 0.0305 + ahead * (0.0195) + x * k, ahead, 0.0050, 0.0050))


def brakes(soup):
    at = np.array([DISC_F, 0.325, 0.605])
    along = np.array([0.0, 0.984, 0.179])
    W = R.caliper(soup, 'steer', at, along, (1, 0, 0), 0.0440, ((-0.0470, 0.0205), (-0.0030, 0.0185), (0.0400, 0.0165)), length=0.156, width=0.050, lugs=((0.0900, 0.0085), (0.0420, -0.0500)), both=True)
    # the hoses: from the bar's master cylinder to a joint on the lower yoke, then to each caliper
    joint = F.stem(F.at_y(0.735)) + F.ahead * 0.035
    top = W(0.070, 0.006, 0.034)
    p = R.pipe(soup, 'hose', [top, top + (0.012, 0.030, 0.004), (0.142, 0.520, 0.640), (0.140, 0.640, 0.585), (0.085, 0.715, 0.575), joint + (0.018, 0.0, 0.0)], 0.0042, 8, node='steer', group='hoses', both=True)
    soup.add('bolt', R.hexagon(W(0.070, 0.006, 0.0365), (1, 0, 0), 0.0080, 0.0060, 0.003), node='steer', group='hoses', both=True)
    # the rear one under the swingarm, on the right
    at = REAR + (DISC_R, -0.093, 0.0350)
    r = (at - REAR) * (0, 1, 1)
    r = r / np.linalg.norm(r)
    along = np.cross([1.0, 0, 0], r)
    R.caliper(soup, 'wheel_r', at - REAR, along, (-1, 0, 0), 0.0350, ((-0.0200, 0.0185), (0.0200, 0.0185)), length=0.098, width=0.046, lugs=((0.0400, -0.0260), (-0.0400, -0.0260)), half=0.034)


def front(soup):
    R.fork(soup, F, 0.085, F.at_y(0.735), F.at_y(0.507), F.at_y(0.952) + 0.0255)
    R.yoke(soup, F, F.at_y(0.775), 0.034, 0.0282, mat='yoke_low', stem_r=0.030, web=0.050)
    R.yoke(soup, F, F.at_y(0.925), 0.021, 0.0282, mat='yoke', stem_r=0.031, web=0.040, step=0.003)


def bars(soup):
    a, b = BAR
    u = c.unit(b - a)
    fw = c.unit(np.cross(u, np.cross([0.0, 0.0, 1.0], u)))                     # ahead, square to the bar
    up = c.unit(np.cross(fw, u))
    if up[1] < 0:
        up = -up
    root = F.leg(F.at_y(0.952)) + F.axis * 0.013 - F.ahead * 0.002
    g0 = a + u * 0.052                                                         # where the rubber begins
    add = lambda m, p, **k: soup.add(m, p, node='steer', group='bars', both=True, **k)

    # the clip-on: a clamp on the fork's top, a forged arm to the tube
    def f(P):
        d = c.pin(P, root - F.axis * 0.013, root + F.axis * 0.011, 0.0365, 0.004)
        arm = c.Path([root + (0.010, 0.0, -0.022), root * 0.45 + a * 0.55 + (0.004, 0.006, -0.006), a - u * 0.020, a + u * 0.004], up=(0, 1, 0))
        d = c.smin(d, c.beam(P, arm, [0.036, 0.032, 0.026, 0.024], [0.022, 0.022, 0.024, 0.024], 0.008), 0.014)
        d = np.maximum(d, 0.0205 - np.linalg.norm(np.cross(P - root, F.axis), axis=1))
        return d

    c.cast(soup, 'clip_on', f, np.minimum(root, a) - 0.05, np.maximum(root, a) + 0.05, 0.0038, node='steer', group='bars', both=True, name='clip-on')
    add('bolt', R.button(root - F.ahead * 0.036 + (0.012, 0, 0), -F.ahead, 0.006, 0.005))
    add('clip_on', pk.tube(np.array([a - u * 0.01, a + u * 0.06]), 0.0112, 12))
    R.grip(soup, g0, b, 0.0166, node='steer')
    # the switch cube, inside the grip
    s = a + u * 0.030
    M = np.stack([u, up, fw])

    def cube(P):
        d = c.block(P, s + up * 0.002, (0.034, 0.040, 0.036), 0.007, M)
        return c.smin(d, c.block(P, s + up * 0.010 - fw * 0.016 + u * 0.001, (0.030, 0.026, 0.016), 0.005, M), 0.005)

    c.cast(soup, 'switch', cube, s - 0.045, s + 0.045, 0.0032, node='steer', group='bars', both=True, name='switches')
    for off, size, look in ((0.0120, (0.012, 0.008, 0.006), 'switch_grey'), (0.0, (0.016, 0.006, 0.005), 'switch_grey')):
        add(look, pk.bevel_box(s + up * (0.004 + off) - fw * 0.0255, size, 0.0015, 2, M.T))
    soup.add('switch_red', pk.bevel_box((s + up * 0.024 - fw * 0.004) * (-1, 1, 1), (0.018, 0.009, 0.012), 0.002, 2, (M * (-1, 1, 1)).T), node='steer', group='bars')
    soup.add('switch_amber', pk.bevel_box(s + up * 0.006 - fw * 0.0262, (0.012, 0.0075, 0.007), 0.002, 2, M.T), node='steer', group='bars')
    # the lever on its perch
    pv = a + u * 0.010 + fw * 0.0340 + up * 0.002
    R.lever(soup, pv, [pv + u * 0.030 + fw * 0.021, pv + u * 0.075 + fw * 0.0350 - up * 0.001, pv + u * 0.125 + fw * 0.0330 - up * 0.002, pv + u * 0.166 + fw * 0.0400 - up * 0.002], both=True, up=up)

    def perch(P):
        d = c.pin(P, a - u * 0.004, a + u * 0.013, 0.0168, 0.002)
        d = c.smin(d, c.block(P, a + u * 0.005 + fw * 0.022, (0.018, 0.024, 0.034), 0.004, M), 0.006)
        return c.smin(d, c.pin(P, a + u * 0.010 + fw * 0.030, a - u * 0.055 + fw * 0.038, 0.0118, 0.002), 0.006)

    c.cast(soup, 'perch', perch, a - 0.085, a + 0.07, 0.0036, node='steer', group='bars', both=True, name='perch')
    # the fluid's box over it
    k = a - u * 0.012 + fw * 0.042 + up * 0.030
    lean = np.stack([c.unit(np.array([1.0, 0, 0]) - 0.15 * u), np.array([0.0, 1.0, 0.0]), np.array([0.0, 0.0, 1.0])])

    def box(P):
        d = c.block(P, k, (0.058, 0.034, 0.052), 0.007, lean)
        return c.smin(d, c.block(P, k + (0, 0.018, 0), (0.064, 0.007, 0.058), 0.003, lean), 0.0015)

    c.cast(soup, 'reservoir', box, k - 0.05, k + 0.05, 0.0034, node='steer', group='bars', both=True, name='reservoir')
    for w in (-1, 1):
        add('bolt', R.button(k + (0.021 * w, 0.0215, 0.018 * w), (0, 1, 0), 0.0035, 0.0018))
    # cables: throttle on the right, the hoses down to the yoke
    m = k * (-1, 1, 1)
    R.pipe(soup, 'hose', [a * (-1, 1, 1) + (-0.02, 0.0, 0.05), (-0.150, 0.905, 0.500), (-0.080, 0.840, 0.515), F.stem(F.at_y(0.735)) + F.ahead * 0.040], 0.0045, 8, node='steer', group='hoses')
    R.pipe(soup, 'hose', [a * (-1, 1, 1) + (0.010, -0.010, 0.012), (-0.150, 0.885, 0.440), (-0.095, 0.820, 0.445), (-0.060, 0.760, 0.420)], 0.0036, 8, node='steer', group='hoses')
    R.pipe(soup, 'hose', [a + (-0.02, 0.0, 0.05), (0.145, 0.890, 0.500), (0.100, 0.800, 0.460), (0.080, 0.700, 0.360)], 0.0045, 8, node='steer', group='hoses')


def drive(soup):
    r = R.sprocket(soup, 'spin_r', CHAIN_X, TEETH)
    n = R.chain(soup, CHAIN_X, FRONT_SPROCKET, R_FRONT, REAR[1:], r)
    print('CHAIN', n, 'links, wheel', round(r, 4))

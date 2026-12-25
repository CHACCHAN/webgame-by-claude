"""The Ninja H2's running gear: wheels with split spokes, radial brakes, fork, bars, the chain beside the single arm (places read off photographs)."""
import math

import numpy as np

import bikeparts as BK
import cast as c
import panelkit as pk
import running as R

BASE, RF, RR = 1.455, 0.300, 0.326
F = R.Front(BASE, RF, 24.9, 0.103, 0.105)
F.head = F.stem(F.at_y(0.86))
REAR = np.array([0.0, RR, -BASE / 2])
TYRE_F = R.Tyre(RF, 0.0600, 0.0365, 0.0445, (0.0, 0.5))
TYRE_R = R.Tyre(RR, 0.1000, 0.0520, 0.0762, (0.5, 1.0))
DISC_F, DISC_R = 0.0700, 0.0850
CHAIN_X, TEETH = 0.1560, 42
FRONT_SPROCKET, R_FRONT = (0.330, -0.050), 0.0450
BAR = (np.array([0.200, 0.911, 0.412]), np.array([0.341, 0.838, 0.345]))
X, Y, Z = np.eye(3)


def forked(n, split, spread, stem, arm, thick, phase=0.0, pocket=0.006):
    """n cast spokes, each of which parts into two arms at the radius `split`: spread = half the angle between their ends at the rim"""
    end = np.array([math.cos(spread), math.sin(spread)]) * 0.186
    fork = np.array([split, 0.0])
    d = end - fork
    L = float(np.hypot(*d))
    d = d / L

    def f(P):
        r = np.hypot(P[:, 1], P[:, 2])
        a = np.arctan2(P[:, 2], P[:, 1]) - phase
        s = 2 * math.pi / n
        a = np.abs((a + s / 2) % s - s / 2)
        u, w = r * np.cos(a), r * np.sin(a)
        x, ht = np.abs(P[:, 0]), np.interp(r, *thick)
        one = np.maximum(w - np.interp(u, [0.02, split], stem), u - split - 0.004)
        t = (u - fork[0]) * d[0] + (w - fork[1]) * d[1]
        q = np.abs(-(u - fork[0]) * d[1] + (w - fork[1]) * d[0])
        two = np.maximum(q - np.interp(t, [0, L], arm), -0.006 - t)
        d2 = c.smin(one, two, 0.010)

        def solid(e, h, k):
            p, v = e + k, x - h + k
            return np.minimum(np.maximum(p, v), 0) + np.hypot(np.maximum(p, 0), np.maximum(v, 0)) - k

        b = solid(d2, ht, 0.005)
        hole = solid(np.maximum(d2 + 0.0052, 0.052 - u), 9.0, 0.002)
        return c.smax(b, -np.maximum(hole, ht - pocket - x), 0.0025)
    return f


def wheels(soup):
    TYRE_F.make(soup, 'spin_f')
    TYRE_R.make(soup, 'spin_r')
    star = forked(5, 0.088, math.radians(17), [0.0215, 0.0165], [0.0100, 0.0118], ([0.03, 0.09, 0.19], [0.0300, 0.0205, 0.0150]), phase=0.35)
    R.wheel(soup, 'spin_f', TYRE_F.rim, star, R.hub_of(0.126, 0.0290, ((0.0630, 0.0045, 0.0540), (-0.0630, 0.0045, 0.0540))))
    star = forked(5, 0.092, math.radians(17), [0.0250, 0.0190], [0.0115, 0.0135], ([0.03, 0.09, 0.19], [0.0420, 0.0300, 0.0215]), phase=0.9)
    R.wheel(soup, 'spin_r', TYRE_R.rim, star, R.hub_of(0.170, 0.0400, ((0.0700, 0.0100, 0.0700), (-0.0700, 0.0100, 0.0560))))
    # the green line round both rims, on the flange's flat
    for nd, t in (('spin_f', TYRE_F), ('spin_r', TYRE_R)):
        pr = np.array(R.rim_profile(t.rim))[4:6]
        for s in (1, -1):
            a, b = pr[0] * .62 + pr[1] * .38, pr[0] * .20 + pr[1] * .80
            q = [tuple(a + (0, .0006)), tuple(b + (0, .0006))]
            P, N, T = pk.lathe([(v[0], v[1] * s) for v in (q if s < 0 else q[::-1])], (0, 0, 0), X, 72)
            soup.add('lime', (P, N, T), node=nd, group='letters')
    # the single nut of the rear wheel on its right, in a turned cone
    soup.add('alloy', pk.lathe([(.0480, -.080), (.0480, -.0865), (.0400, -.0930), (.0330, -.0940)][::-1], (0, 0, 0), X, 32), node='spin_r', group='wheel')
    soup.add('steel', R.hexagon((-.0900, 0, 0), -X, .0290, .0170, .004), node='spin_r', group='wheel')
    soup.add('hole', pk.polygon(np.array([(-.1072, .0170 * math.cos(t), .0170 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 21)[:-1]]), -X), node='spin_r', group='wheel')


def discs(soup):
    for x, o in ((DISC_F, 1), (-DISC_F, -1)):
        R.friction_ring(soup, 'spin_f', x, 0.1295, 0.1650)
        R.carrier(soup, 'spin_f', x, 0.0200, 0.1215, 10, window=(0.0660, 0.1080), out=o, phase=0.2, arm=0.0110)
    R.friction_ring(soup, 'spin_r', DISC_R, 0.0920, 0.1250)
    R.carrier(soup, 'spin_r', DISC_R, 0.0260, 0.0900, 5, arm=0.020, window=(0.0600, 0.0800), out=1, bobbins=False, mat='disc_edge', bolts=(5, 0.047))


CAL = np.array([DISC_F, 0.3300, 0.5870])
ALONG = np.array([0.0, 0.984, 0.179])


def feet(soup):
    BK.fork_feet(soup, F, ((np.array([0.1010, 0.418, 0.602]), 0.104), (np.array([0.1010, 0.340, 0.648]), 0.052)), (np.array([0.112, 0.366, 0.7560]), 0.035))


def brakes(soup):
    W = R.caliper(soup, 'steer', CAL, ALONG, (1, 0, 0), 0.0480, ((-0.0330, 0.0195), (0.0270, 0.0195)), length=0.134, width=0.056, lugs=((0.0800, 0.0060), (0.0300, -0.0480)), both=True)
    joint = F.stem(F.at_y(0.715)) + F.ahead * 0.035
    top = W(0.058, 0.006, 0.034)
    R.pipe(soup, 'hose', [top, top + (0.012, 0.030, 0.004), (0.138, 0.500, 0.640), (0.136, 0.630, 0.575), (0.085, 0.700, 0.560), joint + (0.018, 0.0, 0.0)], 0.0042, 8, node='steer', group='hoses', both=True)
    soup.add('bolt', R.hexagon(W(0.058, 0.006, 0.0365), (1, 0, 0), 0.0080, 0.0060, 0.003), node='steer', group='hoses', both=True)
    at = REAR + (DISC_R, -0.0820, -0.0610)
    r = c.unit((at - REAR) * (0, 1, 1))
    R.caliper(soup, 'wheel_r', at - REAR, np.cross(X, r), (1, 0, 0), 0.0350, ((-0.0200, 0.0165), (0.0200, 0.0165)), length=0.098, width=0.046, lugs=((0.0400, -0.0260), (-0.0400, -0.0260)), half=0.030)


def front(soup):
    R.fork(soup, F, 0.085, F.at_y(0.735), F.at_y(0.507), F.at_y(0.9330) + 0.0145)
    R.yoke(soup, F, F.at_y(0.752), 0.034, 0.0282, mat='yoke_low', stem_r=0.030, web=0.050)
    R.yoke(soup, F, F.at_y(0.925), 0.021, 0.0282, mat='yoke', stem_r=0.031, web=0.040, step=0.003)
    add = lambda m, p, **k: soup.add(m, p, node='steer', group='yokes', **k)
    s = F.at_y(0.9330) + 0.0150
    a, ax = F.leg(s), F.axis
    # the adjusters on the fork's caps and the stem's nut, anodized green
    add('green', R.hexagon(a, ax, 0.0165, 0.0060, 0.005), both=True)
    add('lamp_chrome', pk.lathe([(0.0062, 0.0), (0.0062, 0.0150), (0.0050, 0.0165), (0.0, 0.0165)], a, ax, 14), both=True)
    q = F.stem(F.at_y(0.925)) + ax * 0.0110
    add('green', pk.lathe([(0.0225, 0.0), (0.0225, 0.0060), (0.0205, 0.0080), (0.0125, 0.0080), (0.0125, -0.004)], q, ax, 28))
    # the steering damper across the upper yoke: a black tube, its gold collar, the rod's eye
    m = q + ax * 0.0230 - F.ahead * 0.0060
    add('black_gloss', pk.lathe([(0.0, -0.062), (0.0125, -0.062), (0.0135, -0.060), (0.0135, 0.030), (0.0125, 0.032), (0.0060, 0.032)], m, X, 24))
    add('gold', pk.lathe([(0.0141, -0.020), (0.0141, -0.008), (0.0135, -0.0072)], m, X, 24))
    add('steel', pk.lathe([(0.0050, 0.030), (0.0050, 0.078), (0.0, 0.078)], m, X, 12))
    for x in (-0.050, 0.074):
        add('alloy_dark', pk.bevel_box(m + X * x - ax * 0.0120, (0.0140, 0.0260, 0.0200), 0.003, 2, np.stack([X, ax, F.ahead]).T))


def bars(soup):
    BK.clipons(soup, F, BAR, 0.8950, box=(0.046, 0.040, 0.046))


def drive(soup):
    r = R.sprocket(soup, 'spin_r', CHAIN_X, TEETH)
    n = R.chain(soup, CHAIN_X, FRONT_SPROCKET, R_FRONT, REAR[1:], r)
    print('CHAIN', n, 'links, wheel', round(r, 4))

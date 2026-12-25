"""The NSR250R's running gear: six straight spokes, floating discs, the fork with its sliders below, bars, the chain on the left (places read off photographs)."""
import math

import numpy as np

import bikeparts as BK
import cast as c
import cuts as C
import cage as K
import panelkit as pk
import running as R

BASE, RF, RR = 1.345, 0.293, 0.306
F = R.Front(BASE, RF, 23.25, 0.087, 0.098)
F.head = F.stem(F.at_y(0.82))
REAR = np.array([0.0, RR, -BASE / 2])
TYRE_F = R.Tyre(RF, 0.0550, 0.0330, 0.0380, (0.0, 0.5))
TYRE_R = R.Tyre(RR, 0.0750, 0.0400, 0.0570, (0.5, 1.0))
DISC_F, DISC_R = 0.0660, -0.0720
CHAIN_X, TEETH = 0.0850, 40
FRONT_SPROCKET, R_FRONT = (0.330, -0.070), 0.0400
BAR = (np.array([0.180, 0.872, 0.372]), np.array([0.3120, 0.8350, 0.3100]))
X, Y, Z = np.eye(3)


def wheels(soup):
    TYRE_F.make(soup, 'spin_f')
    TYRE_R.make(soup, 'spin_r')
    star = R.spokes(6, ([0.03, 0.06, 0.12, 0.17, 0.20], [0.0190, 0.0165, 0.0150, 0.0165, 0.0230]), ([0.03, 0.09, 0.20], [0.0250, 0.0185, 0.0140]), 0.0, 0.178, phase=0.20, pocket=0.0050, brim=0.0075)
    R.wheel(soup, 'spin_f', TYRE_F.rim, star, R.hub_of(0.118, 0.0290, ((0.0590, 0.0045, 0.0470), (-0.0590, 0.0045, 0.0470))), mat='rim', lip='rim')
    star = R.spokes(6, ([0.03, 0.06, 0.12, 0.17, 0.20], [0.0230, 0.0190, 0.0170, 0.0185, 0.0260]), ([0.03, 0.09, 0.20], [0.0370, 0.0270, 0.0190]), 0.0, 0.176, phase=0.55, pocket=0.0055, brim=0.0080)
    R.wheel(soup, 'spin_r', TYRE_R.rim, star, R.hub_of(0.140, 0.0350, ((0.0620, 0.0090, 0.0680), (-0.0650, 0.0055, 0.0520))), mat='rim', lip='rim')


def discs(soup):
    for x, o in ((DISC_F, 1), (-DISC_F, -1)):
        R.friction_ring(soup, 'spin_f', x, 0.0960, 0.1380)
        R.carrier(soup, 'spin_f', x, 0.0180, 0.0895, 10, arm=0.0105, window=(0.0540, 0.0780), out=o, phase=0.2, bolts=(6, 0.0400))
    R.friction_ring(soup, 'spin_r', DISC_R, 0.0780, 0.1100)
    R.carrier(soup, 'spin_r', DISC_R, 0.0240, 0.0760, 4, arm=0.020, window=(0.0480, 0.0660), out=-1, bobbins=False, mat='disc_edge', bolts=(4, 0.0400))


CAL = np.array([DISC_F, 0.3300, 0.5620])
ALONG = np.array([0.0, 0.9485, 0.3176])


def feet(soup):
    """the sliders' feet: the axle's clamp, the caliper's two lugs behind, the mudguard's in front"""
    BK.fork_feet(soup, F, ((np.array([0.0940, 0.3700, 0.6070]), 0.090), (np.array([0.0940, 0.2950, 0.6095]), 0.030)), (np.array([0.090, 0.4520, 0.6440]), 0.165))


def brakes(soup):
    W = R.caliper(soup, 'steer', CAL, ALONG, (1, 0, 0), 0.0400, ((-0.0230, 0.0170), (0.0230, 0.0150)), length=0.124, width=0.048, lugs=((0.0520, -0.0300), (-0.0180, -0.0560)), both=True)
    joint = F.stem(F.at_y(0.690)) + F.ahead * 0.030
    top = W(0.052, 0.006, 0.030)
    R.pipe(soup, 'hose', [top, top + (0.012, 0.028, -0.004), (0.128, 0.500, 0.560), (0.126, 0.610, 0.520), (0.080, 0.672, 0.510), joint + (0.016, 0.0, 0.0)], 0.0042, 8, node='steer', group='hoses', both=True)
    soup.add('bolt', R.hexagon(W(0.052, 0.006, 0.0325), (1, 0, 0), 0.0080, 0.0060, 0.003), node='steer', group='hoses', both=True)
    # the rear one over the disc, on the right
    at = REAR + (DISC_R, 0.0560, 0.0740)
    r = c.unit((at - REAR) * (0, 1, 1))
    R.caliper(soup, 'wheel_r', at - REAR, np.cross(X, r), (-1, 0, 0), 0.0330, ((-0.0180, 0.0150), (0.0180, 0.0150)), length=0.088, width=0.042, lugs=((0.0360, -0.0240), (-0.0360, -0.0240)), half=0.030)


def front(soup):
    o, ax = F.leg(0.0), F.axis
    add = lambda m, p, g='fork', **k: soup.add(m, p, node='steer', group=g, both=True, **k)
    top = F.at_y(0.865) + 0.0340
    # the cast slider with its shoulders, the dust seal, the chromed tube, its cap
    add('fork_low', pk.lathe([(0.0, -0.0410), (0.0180, -0.0410), (0.0225, -0.0380), (0.0250, -0.0300), (0.0262, 0.0), (0.0285, 0.0800), (0.0305, 0.1000), (0.0305, 0.2280), (0.0325, 0.2360), (0.0335, 0.2420), (0.0335, 0.2640), (0.0320, 0.2680), (0.0230, 0.2680)], o, ax, 32))
    add('rubber', pk.lathe([(0.0315, 0.2660), (0.0322, 0.2700), (0.0322, 0.2760), (0.0260, 0.2830), (0.0208, 0.2840)], o, ax, 28))
    add('fork_in', pk.lathe([(0.0205, 0.2600), (0.0205, top - 0.0130)], o, ax, 28))
    add('gold', pk.lathe([(0.0205, top - 0.0135), (0.0215, top - 0.0125), (0.0215, top - 0.0040), (0.0200, top - 0.0020), (0.0130, top - 0.0020)], o, ax, 28))
    add('gold', R.hexagon(o + ax * (top - 0.0026), ax, 0.0130, 0.0060))
    add('steel', pk.lathe([(0.0048, 0.0), (0.0048, 0.0100), (0.0036, 0.0112), (0.0, 0.0112)], o + ax * (top + 0.0034), ax, 12))
    R.yoke(soup, F, F.at_y(0.700), 0.032, 0.0214, mat='yoke_low', stem_r=0.028, web=0.044)
    R.yoke(soup, F, F.at_y(0.865), 0.020, 0.0214, mat='yoke', stem_r=0.029, web=0.036, step=0.003)
    one = lambda m, p: soup.add(m, p, node='steer', group='yokes')
    q = F.stem(F.at_y(0.865)) + ax * 0.0105
    one('steel', R.hexagon(q, ax, 0.0190, 0.0100, 0.003))
    # the ignition's lock before it
    k = q + F.ahead * 0.0500 - ax * 0.0080
    one('plastic', pk.lathe([(0.0215, -0.0300), (0.0215, 0.0080), (0.0195, 0.0105), (0.0155, 0.0110)], k, ax, 24))
    one('steel', pk.lathe([(0.0155, 0.0100), (0.0150, 0.0130), (0.0, 0.0130)], k, ax, 20))
    one('hole', pk.bevel_box(k + ax * 0.0131, (0.0024, 0.0008, 0.0090), 0.0003, 1, np.stack([X, ax, F.ahead]).T))


def bars(soup):
    BK.clipons(soup, F, BAR, 0.8220, box=(0.044, 0.036, 0.044), reach=0.158)


def drive(soup):
    r = R.sprocket(soup, 'spin_r', CHAIN_X, TEETH)
    n = R.chain(soup, CHAIN_X, FRONT_SPROCKET, R_FRONT, REAR[1:], r)
    print('CHAIN', n, 'links, wheel', round(r, 4))


def guard(soup):
    """the mudguard close round the tyre, its two feet down to the sliders"""
    ax = F.axle
    rows = []
    for a in np.radians(np.linspace(-42, 66, 64)):
        d = np.array([0.0, math.cos(a), math.sin(a)])
        w = 0.0670 - 0.0110 * max(0.0, math.degrees(a) / 66) ** 2
        t = np.linspace(-1, 1, 41)
        x = w * np.sin(t * math.pi / 2)
        r = RF + 0.0290 - 0.0440 * (1 - np.sqrt(np.maximum(0, 1 - np.abs(t) ** 3.2))) ** 1.15
        rows.append(ax + np.stack([x, d[1] * r, d[2] * r], 1))
    s = C.outward(C.grid(np.array(rows)), Y)

    def edge(P):
        """round before and behind; the feet by the sliders reach further down than the rest"""
        q = P - ax
        a, r, x = np.degrees(np.arctan2(q[:, 2], q[:, 1])), np.hypot(q[:, 1], q[:, 2]), np.abs(q[:, 0])
        long = np.maximum(a - 64 + 16 * (x / 0.066) ** 3.0, -a - 40 + 12 * (x / 0.066) ** 3.0)
        low = np.interp(a, [-42, -26, -14, 6, 22, 66], [RF - .002, RF - .002, RF - .014, RF - .014, RF - .002, RF + .001]) - r
        return np.maximum(long / 170, low)

    s, _ = s.cut(edge)
    K.panel(soup, 'livery_red', s, group='guard', node='steer', both=False, r=0.0022, depth=0.0060, deg=30)
    # its stays and their bolts
    for a in (-8, 3):
        t = math.radians(a)
        p = ax + (0, math.cos(t) * (RF + 0.0050), math.sin(t) * (RF + 0.0050))
        soup.add('bolt', R.button(p + X * 0.0672, c.unit(np.array([1, .15, 0])), 0.0062, 0.0030, 12), node='steer', group='guard', both=True)
    m = ax + (0.0800, math.cos(math.radians(-4)) * (RF + 0.004), math.sin(math.radians(-4)) * (RF + 0.004))
    soup.add('alloy_dark', pk.bevel_box(m, (0.0200, 0.0300, 0.0560), 0.004, 2), node='steer', group='guard', both=True)

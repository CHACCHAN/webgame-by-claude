"""The Hayabusa's running gear: wheels, brakes, fork, bars, the chain drive (running.py makes the parts; places read off photographs)."""
import math

import numpy as np

import bikeparts as BK
import cast as c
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
    BK.fork_feet(soup, F, ((np.array([0.1010, 0.428, 0.611]), 0.104), (np.array([0.1010, 0.355, 0.664]), 0.052)), (np.array([0.112, 0.352, 0.7700]), 0.035))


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
    BK.clipons(soup, F, BAR, 0.952)


def drive(soup):
    r = R.sprocket(soup, 'spin_r', CHAIN_X, TEETH)
    n = R.chain(soup, CHAIN_X, FRONT_SPROCKET, R_FRONT, REAR[1:], r)
    print('CHAIN', n, 'links, wheel', round(r, 4))

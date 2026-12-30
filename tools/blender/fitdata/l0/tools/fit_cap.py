"""Local fit of the L0 taper, holding the photographs and lamps fixed.

    python3 -B tools/fit_cap.py out.json

The 55 projected points are measurements. The starting curves, transition
lengths and weights are estimates. The lowest corner on c12 is uncertain,
so its rays receive much less weight. No image data are needed here.
"""
import json
import sys
from pathlib import Path

import numpy as np

from cap import CHECK, END, HIGH, LOW, C, S, prow, radial, report

# Free dimensions describe full sections, before the taper. Smooth the
# approach to the first 3 m, where a long shoulder is visible on c07.
BASE = np.array([
    #  d   top    yw     hw     bot     nt    nb   lean   tuck
    [.4, 1.475, .827, 1.302, .356, 1.88, 3.10, .012, .010],
    [.6, 1.473, .850, 1.320, .321, 1.92, 3.70, .015, .012],
    [.9, 1.471, .890, 1.334, .304, 1.97, 4.41, .020, .017],
    [1.8,1.485, 1.03, 1.344, .316, 2.17, 4.31, .040, .041],
    [3.2,1.545, 1.23, 1.356, .36,  2.49, 3.27, .070, .080],
])


# The subsequent fit_rise pass moves these sections. Hold their heights at
# the values used for this solve, as the fairing filter looks past 3.2 m.
ORIGINAL_RISE = {5.2: 1.657, 7.6: 1.807, 10.: 2.233, 12.4: 2.58, 14.2: 3.116}


def candidate(x):
    t = BASE.copy()
    # At most two smooth controls for each dimension. A very flexible
    # table can match the outline but give folds in the reflections.
    w = np.array([1., .78, .48, .1, 0.])
    v = np.array([.06, .25, .64, 1., .13])
    for i, amount in enumerate([.022, .060, .043, .039, .16, .62], 1):
        t[:, i] += amount * (x[1+2*i]*w + x[2+2*i]*v)
    # Start rounding the lower quadrant well ahead of the first
    # station. No flat in the derivative of the undercut at d=.4.
    first = t[0].copy()
    first[0], first[3], first[4], first[6] = 0., first[3]-.021, first[4]+.044, 1.98
    tail = [[d, ORIGINAL_RISE.get(d, top), *rest] for d, top, *rest in S._NOSE if d > 3.2]
    table = [first.tolist(), *t.tolist(), *tail]
    return dict(nose=table, cap=dict(df=.4, yc=.62 + .055*x[0], m=2.43 + .16*x[1], fall=.175 + .022*x[2]))


def panel(xyz):
    # The first intersection, interpolated between the sampled rings.
    half = xyz[1:, :S.HALF_N]
    ds = S.NOSE_TIP-half[:, 0, 2]
    # Fixed probe positions, independent of later changes to the window rims.
    for x, y in [(x, S.HEAD_Y) for x in S.HEAD_X] + [(0., .807), (0., .570)]:
        widths = [np.interp(y, ring[:, 1], ring[:, 0], left=-1., right=-1.) for ring in half]
        j = np.argmax(np.array(widths) >= x)
        if j == 0:
            yield 0.
        else:
            yield np.interp(x, widths[j-1:j+1], ds[j-1:j+1])


def residuals(a):
    q = 1.65*np.tanh(a)
    S.load_shape(candidate(q))
    xyz = prow()
    depth = (np.array(list(panel(xyz))) - [.017, .025, .011, .004]) / [.002, .002, .004, .003]
    r = np.r_[radial(xyz, LOW, 'c07')/1.4, radial(xyz, HIGH, 'c07')/1.4,
              radial(xyz, END, 'c12')/[3., 3., 3., 6., 4., 3., 2., 2., 2., 2.],
              radial(xyz, CHECK, 'c09')/2.2]
    # The camera on c12 sees the dark underside at a grazing angle.
    # Do not chase the extreme corner by dropping the floor and then
    # hauling it back up, or by making the plan narrower behind the tip.
    table = np.array(S.NOSE.table)[1:6]
    low = np.minimum(table[:, 4]-.301, 0.)/.008
    waist = np.minimum(np.diff(table[:, 3])-.002, 0.)/.004
    curl = np.maximum(np.diff(table[:, 6])-.85, 0.)/.15
    return np.r_[r, depth, low, waist, curl, a]


def solve():
    a, cost = C.lm(residuals, np.zeros(15), steps=25, eps=np.full(15, .0002))
    print('cost', cost, 'weights', a.round(3))
    fit = candidate(1.65*np.tanh(a))
    fit['nose'] = np.array(fit['nose']).round(4).tolist()
    fit['cap'] = {k: round(float(v), 4) for k, v in fit['cap'].items()}
    S.load_shape(fit)
    xyz = prow()
    print(fit['cap'])
    print(np.array(fit['nose'])[:6])
    print('lamp and camera depth', np.round(np.array(list(panel(xyz)))*1000., 2))
    report(xyz)
    return fit


if __name__ == '__main__':
    Path(sys.argv[1]).write_text(json.dumps(solve(), indent=2)+'\n')

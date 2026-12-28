"""Recover the proportions of a PS33H from four strips and two close-ups.

Units: metres; horizontal u goes from the end towards the centre of the
MoHa (positive z), with zero at the insulator rows' midpoint. The model
is a two-link arm. Roof stations are in stations.py. The contact wires
in g05 cross the view and are not a measurement of the strip height.
"""
import math
import numpy as np
from scipy.optimize import least_squares
from stations import measured, PANTO

V = np.array


def elbow(shaft, head, lower, upper):
    """Intersection of two circles, the knee on the car-end side."""
    delta = head - shaft
    d = np.linalg.norm(delta)
    span = .5*(lower**2 - upper**2 + d*d)/d
    off = math.sqrt(max(0., lower**2 - span**2))
    return shaft+(delta*span + V([-delta[1], delta[0]])*off)/d


def project(points, camera, centre):
    # Camera facing transversely towards the train, free to move
    # along the car and above it. Perspective matters for g05.
    beta, alpha, roll, target, target_y, scale, distance = camera
    b, a, r = np.deg2rad([beta, alpha, roll])
    right = V([np.cos(b), np.sin(b), 0.])
    towards = V([-np.sin(b)*np.cos(a), np.cos(b)*np.cos(a), np.sin(a)])
    up = np.cross(right, towards)
    transform = V([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]])
    p = V(points) - V([target, 0., target_y])
    return centre + scale * (p @ V([right, -up]).T @ transform.T) / (1-(p@towards)/distance)[:, None]


SCAN = {k: measured(k) for k in PANTO}
# A fixture/arm fit. The wire can be lower or higher in each passage.
# Keep height and offset of the head free per image, with a weak prior
# that its longitudinal drift across all four operating views is small.
FEET_CENTRE = np.mean([scan['feet'] for scan in SCAN.values()])
# names, initial values, reference uncertainty
PRIOR = [
    ('spacing', 1.29, .06), ('transverse', 1.18, .21), ('shaft', .02, .13), ('shaft_y', 3.798, .07),
    ('lower', 1.18, .29), ('upper', 1.45, .29), ('shoe offset', .30, .11), ('shoe height', .11, .035),
    ('strip spacing', .24, .075), ('strip length', 1.03, .19), ('insulator top', 3.745, .048),
    ('g03 working height', 4.96, .32), ('g05 working height', 4.55, .78),
    # camera yaw, pitch, sensor roll, offsets, pixels per metre, distance
    ('g03 az', 4., 9.), ('g03 el', -13., 6.), ('g03 twist', 0., 2.),
    ('g03 target', .03, .26), ('g03 centre y', 4.25, .22), ('g03 scale', 106., 14.), ('g03 distance', 10.5, 3.5),
    ('g05 az', 17., 7.), ('g05 el', 46., 13.), ('g05 twist', 1., 6.),
    ('g05 target', -.14, .42), ('g05 centre y', 3.86, .17), ('g05 scale', 380., 42.), ('g05 distance', 6.6, 3.0),
]

# Camera points read on the originals (450 x 300, 1280 x 853).
# The narrow bracket on the knee and the two outer carbon strips are
# distinct from the tip of a horn and the wires in the background.
OBS_03 = [
    ('foot0', (150, 199), 4), ('foot1', (292, 199), 4),
    ('shaft', (213, 200), 5), ('knee', (110, 143), 2.0),
    ('head', (254, 89), 3), ('top0', (241, 72), 5), ('top1', (266, 72), 5),
]
OBS_05 = [
    ('foot0far', (422, 366), 5), ('foot0', (558, 719), 5),
    ('foot1far', (895, 305), 19), ('foot1', (1085, 646), 6),
    ('shaft', (731, 429), 15), ('knee', (263, 419), 13),
    ('head', (824, 235), 19),
    ('strip0far', (702, 55), 11), ('strip1far', (790, 41), 11),
    ('strip0', (864, 348), 19), ('strip1', (966, 334), 19),
]


def shape(x, height):
    pitch, breadth, u, y, lower, upper, offset, high, spacing, width, feet = x[:11]
    top = V([offset, height-high])
    shaft = V([u, y])
    knee = elbow(shaft, top, lower, upper)
    return dict(shaft=(u,0,y), knee=(knee[0],0,knee[1]), head=(top[0],0,top[1]),
                **{f'foot{i}'+end: ((i-.5)*pitch, side*.5*breadth, feet)
                   for side,end in ((1,''),(-1,'far')) for i in (0,1)},
                **{f'strip{i}'+end: (offset+(i-.5)*spacing, side*.5*width, height)
                   for side,end in ((1,''),(-1,'far')) for i in (0,1)},
                **{f'top{i}': (offset+(i-.5)*spacing,0,height) for i in (0,1)})


def project_residuals(x):
    for height, cam, centre, marks in ((x[11], x[13:20], (225,150), OBS_03),
                                       (x[12], x[20:27], (640,426.5), OBS_05)):
        model = shape(x, height)
        uv = project([model[k] for k, _, _ in marks], cam, centre)
        residual = uv-V([p for _,p,_ in marks])
        yield marks, residual, cam[5]


def zero(skip=None):
    return np.mean([scan['feet'] for name, scan in SCAN.items() if name != skip])


def fit(fixed05=None, skip=None):
    centre = zero(skip)
    initial = V([p[1] for p in PRIOR])
    sigma = V([p[2] for p in PRIOR])
    if fixed05 is not None:
        initial[12] = fixed05
        sigma[12] = .0001

    def objective(x):
        data = [(x-initial)/sigma]
        for marks, err, _ in project_residuals(x):
            data.append((err/V([m[2] for m in marks])[:, None]).flatten())
        # Canon EOS Kiss X4 22.3 mm wide sensor, EXIF 55 mm. Keep
        # allowance for cropping when the image was made web-sized.
        data.append(V([(x[18]*x[19] - 450*55/22.3)/100]))
        for name, strip in SCAN.items():
            if name == skip:
                continue
            data.append((V(strip['feet']) - centre - V([.5,-.5])*x[0])/.022)
            pred = shape(x, strip['contact'])
            for k, p, scale in zip(('shaft','knee','head'), strip['pivots'], (.058, .038, .035)):
                u, _, y = pred[k]
                data.append((V([centre+u,y])-V(p))/scale)
        return np.concatenate(data)
    bounds = [(-np.inf, np.inf)] * len(initial)
    for k in (11,12):
        bounds[k] = (3.92,5.65)
    for k in (19,26):
        bounds[k] = (2.65,48.)
    result = least_squares(objective, initial, bounds=V(bounds).T, loss='soft_l1', max_nfev=500)
    assert result.success, result.message
    if skip:
        return result.x
    print('fit g05', fixed05, 'cost', round(result.cost,2))
    for (name, _, _), value in zip(PRIOR, result.x):
        print('%s %.4f' % (name, value))
    for marks, err, scale in project_residuals(result.x):
        rms = np.sqrt(np.mean(np.sum(err**2, axis=1)))
        print(len(marks),'points, RMS %.2f px / %.2f cm at centre' % (rms, rms*100/scale))
        for (name, _, _), diff in zip(marks, err):
            print('%s: %+.1f %+.1f' % (name,*diff))
    return result.x


if __name__ == '__main__':
    print('centre z %.4f' % FEET_CENTRE)
    fit()
    fit(3.95)
    all_errors = []
    for k, strip in SCAN.items():
        x = fit(skip=k)
        pred = shape(x, strip['contact'])
        residuals = [np.linalg.norm(V((zero(k) + pred[j][0], pred[j][2])) - V(q))
                     for j,q in zip(('shaft','knee','head'), strip['pivots'])]
        all_errors.extend(residuals)
        print(k, 'withheld joints at observed wire height, cm', *[round(100*v,2) for v in residuals])
    print('leave one side out RMS %.3f cm, max %.3f cm' %
          (100*np.sqrt(np.mean(np.square(all_errors))), 100*max(all_errors)))

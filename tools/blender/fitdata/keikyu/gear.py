"""Extract longitudinal stations from the 2019 side views and solve
the head cab roof detail from the earlier photos. Re-run with fit's
python. All observations are numbers, in pixels. No photo is required.
"""
from statistics import mean, pstdev
from math import hypot
import sys
sys.dont_write_bytecode = True
from sides import CARS

# The first and last motors face opposite ways. For the comparison the
# trailer's front is at image left. The + direction is the facing end of
# a cab car (the same convention as carN's local frame in the glTF).
FACING = {'c1017a': -1, 'c1018a': -1, 'c1023a': -1, 'c1024a': 1,
          'c1401a': -1, 'c1401b': 1, 'c1404a': 1, 'c1404b': -1}
# Left and right edges of cooler, division between the hood and louvres.
# Use both of the older 8-car train's motors and both trailers. Check
# against newer 4-car images separately, as equipment may have changed.
COOLER = {
    'c1017a': (532, 645, 759), 'c1018a': (532, 645, 759),
    'c1023a': (532, 645, 759), 'c1024a': (441, 555, 669),
    'c1401a': (532, 645, 759), 'c1401b': (440, 554, 668),
    'c1404a': (441, 555, 669), 'c1404b': (532, 645, 759),
}
# Two upright white rails from 2007-08 and a pair of wider ventilators.
# The small grey post at 104/1098 in the 2019 scans is absent in 2007.
TOP = {'c1017a': (134, 229, 337, 382, 422, 850),
       'c1024a': (1067, 973, 864, 820, 779, 350)}
# Two insulator feet, shaft, knee and shoe. The drop to the wire is a
# working height, not a design dimension. Read the elbow pivot rather
# than the offset crank at the end. The images are from one location.
PICKUP = {'c1018a': ((148,213,192,134,213), (1052,987,1007,1066,987)),
          'c1023a': ((148,213,192,134,213), (1052,987,1007,1066,987))}
# Viewed from the sea side of the train. Main box positions repeat in
# the train frame, not in the frame of the backward-facing cab.
LIDS = {'c1017a': (321,334,340,377,390,417,434,450,532,617,651,686,701,712,762,774,818,830,871),
        'c1024a': (321,334,340,377,390,417,434,450,532,617,651,686,701,712,762,774,818,830,871),
        'c1018a': (334,347,421,466,477,514,520,569,616,655,731,748,779,821,831,864),
        'c1023a': (334,347,421,466,477,514,520,569,616,655,731,748,779,821,831,864)}


def station(key, u, facing=True):
    """Axle midpoint as origin, pivot spacing 12.0 m, as in sides.py."""
    _, axes, *_ = CARS[key]
    scale = (mean(axes[2:]) - mean(axes[:2]))/12
    return (FACING[key] if facing else -1)*(u-mean(axes))/scale


def samples():
    def show(name, rows):
        print(name, ' '.join(f'{mean(v):.3f}±{pstdev(v):.3f}' for v in zip(*rows)))
    for which in (('c1017a', 'c1018a', 'c1023a', 'c1024a'), ('c1401a','c1401b','c1404a','c1404b')):
        co = [sorted(station(k, u) for u in COOLER[k]) for k in which]
        show('CU-71H '+which[0]+' first/partition/last/length', [r+[r[-1]-r[0]] for r in co])
    show('two aerials and ventilators', [[station(k, u) for u in row] for k,row in TOP.items()])
    for keys in [('c1017a', 'c1024a'), ('c1018a', 'c1023a')]:
        show('boxes '+keys[0], [[station(k, u, False) for u in LIDS[k]] for k in keys])
    show('foot/foot/shaft/knee/shoe', [[abs(station(k,u)) for u in side]
                                       for k,pan in PICKUP.items() for side in pan])
    # First pickup, on the wire. The 5.0 m height in game is independent.
    # Use the roof centre as datum, vertical scale from the door. As the
    # pickup is close to the centre plane the vertical shift cancels.
    k = 'c1018a'
    _, _, _, (top, bottom), *_ = CARS[k]
    sy = (bottom-top)/1.85
    shaft, elbow, shoe = [(station(k,u), 3.645+(122-v)/sy) for u,v in [(192,108),(134,70),(213,41)]]
    print('photo pivots', shaft, elbow, shoe)
    print('approximate distances', round(hypot(*(a-b for a,b in zip(shaft,elbow))),3),
          round(hypot(*(a-b for a,b in zip(elbow,shoe))),3))


# Crops x,y,w,h,displayed width. Front and rear corners of top rail
# visible in k05, k06, k08. Each single pixel at source represents
# approx 3–7 mm at this part of the train (ignoring camera fit error).
ROOF = {
    'k05': ((274,233,375,186,840), (270,201), (373,215)),
    'k06': ((1400,337,596,240,1160), (868,261), (750,286)),
    'k08': ((255,0,400,164,920), (455,173), (521,196)),
}


def aerial():
    import numpy as np
    import survey as Q
    from scipy.optimize import least_squares

    def err(k, i, p):
        (x,y,w,h,sz), *ends = ROOF[k]
        obs = (np.array(ends[i])+.5)*w/sz+np.array([x,y])-.5
        return (Q.cameras[k].project(p)-obs)*Q.cameras[k].mm()*.1

    def loss(v):
        return np.ravel([err(k,i,[v[0],v[1],z]) for k in ROOF for i,z in enumerate([7.18, 5.73])])

    fit = least_squares(loss, (.0, 3.94), loss='soft_l1', f_scale=1.2)
    print('rail x,y', fit.x, 'residuals cm', loss(fit.x).reshape(-1,2).round(2))
    for k, (crop,*_) in ROOF.items():
        x,y,w,h,sz = crop
        c = Q.cameras[k]
        def uv(p):
            return np.round((c.project(p)-np.array([x,y])+.5)*sz/w-.5,1)
        print(k,'extra post, vent edges, short aerial',*[uv(p) for p in [
            [0,3.89,7.66], [-.24,3.89,4.05], [.24,3.89,4.05], [fit.x[0],fit.x[1],3.055]]])


if __name__ == '__main__':
    samples()
    aerial()

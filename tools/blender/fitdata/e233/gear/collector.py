"""Fit the PS33D mechanism on six passages and a close view.

The sign of u is towards the middle of the motor car, lateral positive
towards the camera. Fit two links at the observed contact height. Keep
the close view's height free, and hold out each strip in turn. All
lengths are metres, all pixels refer to the sources in ref/list.json.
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
    # along the car and above it. Perspective matters at the near feet.
    beta, alpha, roll, target, target_y, scale, distance = camera
    b, a, r = np.deg2rad([beta, alpha, roll])
    right = V([np.cos(b), np.sin(b), 0.])
    towards = V([-np.sin(b)*np.cos(a), np.cos(b)*np.cos(a), np.sin(a)])
    up = np.cross(right, towards)
    transform = V([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]])
    p = V(points) - V([target, 0., target_y])
    return centre + scale * (p @ V([right, -up]).T @ transform.T) / (1-(p@towards)/distance)[:, None]


SCAN = {k: measured(k) for k in PANTO}

PRIOR = [
    ('pitch',1.296,.050), ('span',1.13,.19), ('shaft',.01,.095), ('shaft_y',3.78,.044),
    ('lower',1.25,.15), ('upper',1.48,.15), ('offset',.29,.08), ('head',.115,.030),
    ('strip pitch',.241,.040), ('wear length',1.00,.13), ('stand',3.63,.026),
    ('close height',4.55,.41), ('az',-37.,12.), ('el',30.,10.), ('roll',.0,3.),
    ('target',.0,.21), ('centre y',4.02,.19), ('scale',530.,94.), ('distance',7.,3.8),
]

# Left/right insulated supports are unequal. Use the centroids at
# the base plates. The lower rod is visible against a silver tube behind.
MARKS = [
    ('foot0',(430,808),7.), ('foot1',(984,1090),7.),
    ('foot0far',(856,599),10.), ('foot1far',(1404,847),7.),
    ('shaft',(929,739),15.), ('knee',(467,304),11.),
    ('strip0',(771,390),17.), ('strip0far',(1219,196),14.),
    ('strip1',(886,440),17.), ('strip1far',(1338,235),14.)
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


def projection(x):
    values = shape(x,x[11])
    return project([values[k] for k,uv,e in MARKS], x[12:], (900.,599.)) - V([uv for _,uv,e in MARKS])


def zero(skip=None):
    return np.mean([s['feet'] for k,s in SCAN.items() if k!=skip])


def residuals(x, zero_z, scan):
    pred = shape(x, scan['contact'])
    result = [V([zero_z+pred[k][0],pred[k][2]])-p for k,p in zip(('shaft','knee','head'),scan['pivots'])]
    return V(result)


def stowed(x, knee_y=3.872):
    # J-TREC technical report 2, p.102 gives the folded envelope.
    # Allow the head to travel towards the end of the car on approach
    # to stowage. Require the upper tube to clear the transverse shaft.
    h = 3.945-x[7]
    dz = math.sqrt(x[5]**2-(h-knee_y)**2)
    k = -math.sqrt(x[4]**2-(knee_y-x[3])**2)
    separation = ((knee_y-x[3])*dz-k*(h-knee_y))/x[5]
    return k+dz,separation


def fit(skip=None):
    centre = zero(skip)
    init = V([p[1] for p in PRIOR])
    sigma = V([p[2] for p in PRIOR])
    def error(x):
        data = [(x-init)/sigma,(projection(x)/V([e for _,uv,e in MARKS])[:,None]).flatten()]
        dx,sep = stowed(x)
        data.append(V([min(0.,sep-.061)/.001,min(0.,dx-.206)/.008]))
        for k,scan in SCAN.items():
            if k==skip:
                continue
            data.append((V(scan['feet'])-centre-V([.5,-.5])*x[0])/.021)
            data.append((residuals(x,centre,scan)/V([.038,.030,.028])[:,None]).flatten())
        return np.concatenate(data)
    bounds = [(-np.inf,np.inf)]*len(init)
    bounds[4] = (.88,1.70)
    bounds[5] = (1.02,1.94)
    bounds[3] = (3.7,3.9)
    bounds[7] = (.085,.18)
    bounds[11] = (3.95,5.65)
    bounds[-1] = (2.5,40.)
    result = least_squares(error,init,bounds=V(bounds).T,loss='soft_l1',max_nfev=300)
    assert result.success,result.message
    return result.x


if __name__=='__main__':
    x = fit()
    for (name,_,_),v in zip(PRIOR,x):
        print('%s %.5f'%(name,v))
    print('centre %.5f shaft %.5f head %.5f' % (zero(),zero()+x[2],zero()+x[6]))
    print('stowed drift %.7f, shaft separation %.5f'%stowed(x))
    err = projection(x)
    print('RMS %.3f px (%.3f cm at centre)'%(np.sqrt(np.sum(err**2)/len(err)),100*np.sqrt(np.sum(err**2)/len(err))/x[-2]))
    for (k,_,_),p in zip(MARKS,err):
        print(k,*np.round(p,1))
    out = []
    for k, data in SCAN.items():
        d = 100*np.linalg.norm(residuals(fit(k),zero(k),data),axis=1)
        print('withheld',k,'cm',*np.round(d,2))
        out.extend(d)
    print('RMS %.3f cm, max %.3f cm'%(np.sqrt(np.mean(np.square(out))),max(out)))

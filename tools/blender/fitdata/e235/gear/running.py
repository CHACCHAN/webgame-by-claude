"""Independent projection of three E235 running-gear details. Fit's $PY.

Solve for camera using two axle centres, the visible wheel rims and
cross-beam caps. Then intersect additional image rays with the appropriate
plane, e.g. the yaw damper line. Photos remain local. The 1152-wide
measurement grid is a resize of the *whole* image, not a crop.
"""
import argparse
import json
import math
import numpy as np
from scipy.optimize import least_squares
from collector import project

# Along the image towards the right, outwards and above rail.
# Locations of the measured outermost rim on the wheel and of a
# boss on the end of the transverse tube are approximate.
BASE = [
    (-1.050, 1.090, .430), (1.050, 1.090, .430),
    (-1.050, .625, .006), (1.050, .625, .006),
    (-.255, 1.082, .565), (.255, 1.082, .565),
]
CENTRE = {'g00': (576,384), 'g01': (576,384), 'g02': (225,150)}
CALIB = {
    'g00': [(144,461), (1031,442), (207,575), (949,555), (516,396), (732,390)],
    'g01': [(286,473), (987,461), (251,611), (924,589), (599,416), (748,410)],
    'g02': [(80,165), (370,166), (91,216), (356,216), (193,145), (258,145)],
}
# Read the *outer* rim. Its radius is known, but the angular positions
# of the pixels are not. Do not read the flange peeking out behind it.
RIM = {
    'g00': [
        [(61,498),(93,540),(137,567),(177,578),(226,579),(271,565),(313,538),(339,506),(354,466)],
        [(819,493),(851,525),(890,546),(936,554),(975,549),(1015,531),(1048,503),(1067,472)]],
    'g01': [
        [(113,415),(104,464),(112,522),(143,566),(183,598),(226,613),(260,616),(299,611),
         (338,593),(371,566),(393,531)],
        [(807,500),(832,544),(862,569),(901,587),(939,591),(973,585),(1004,570),(1031,543),(1044,524)]],
    'g02': [
        [(47,185),(61,204),(90,216),(123,209),(147,185)],
        [(312,182),(323,199),(350,215),(377,213),(400,194)]],
}


def unproject(x, pixels, out, centre):
    # Intersect each ray with the plane x=out. Camera vector convention
    # matches collector.project except out is measured from the track centre.
    b,a,r = np.deg2rad(x[:3])
    horiz = np.array([np.cos(b),np.sin(b),0.])
    normal = np.array([-np.sin(b)*np.cos(a), np.cos(b)*np.cos(a), np.sin(a)])
    vert = np.cross(horiz,normal)
    u,v = (np.array(pixels)-centre).T/x[5]
    p = np.array([x[3],1.05,x[4]])
    eye = p+x[6]*normal
    rays = (-x[6]*normal + np.outer(np.cos(r)*u+np.sin(r)*v,horiz)
            + np.outer(np.sin(r)*u-np.cos(r)*v,vert))
    return (eye + rays*((out-eye[1])/rays[:,1:2]))[:,[0,2]]


# Verify the plane on the air suspension, side beam and end bars.
# These observations are kept out of camera fitting.
CHECKS = [
    ('air', (0,1.28,.864), [(612,266),(663,315),(225,109)]),
    ('block', (0,1.04,.415), [(620,452),(673,456),(225,168)]),
    ('stay L', (-1.32,1.08,.37), [(39,498),(196,506),(43,177)]),
    ('stay R', (1.32,1.08,.37), [(1110,470),(1058,489),(403,175)]),
    ('spring seat L', (-1.05,1.034,.60), [(136,376),(266,407),(75,139)]),
    ('spring seat R', (1.05,1.034,.60), [(1028,355),(1009,398),(378,139)]),
]

# name, estimated depth, list of manually recorded points in that plane
OUTLINE = {
    'g00': [
        ('axle',1.086, [(99,462),(191,459),(147,415),(147,502)]),
        ('screws',1.11, [(122,456),(153,449),(149,476)]),
        ('left pivot',1.04, [(370,458),(371,408),(340,437),(405,443)]),
        ('nameplate',1.02, [(374,320),(429,324),(428,356),(374,356)]),
        ('height rod',1.08, [(834,236),(835,490)]),
    ],
    'g01': [
        ('anchor',1.179, [(365,284),(465,284),(422,464),(407,441),(439,441)]),
        ('yaw',1.181, [(437,466),(698,460),(568,445),(567,482),(454,450),(453,481)]),
        ('link',1.142, [(680,410),(717,461),(612,408)]),
        ('cable',1.155, [(148,286),(113,542),(186,547),(208,491),(227,455)]),
        ('right sensor',1.16, [(897,303),(898,460),(962,461),(965,304)]),
    ],
    'g02': [
        ('hose',1.13, [(15,96),(12,182),(36,195),(60,172)]),
        ('sensor',1.139, [(380,95),(382,178),(425,179),(429,99)]),
    ],
}


def solve(name):
    centre = CENTRE[name]
    ref = np.array(BASE)-np.array([0.,1.05,0.])
    obs = np.array(CALIB[name])
    init = np.array([0., 4., -1., 0., .60, (obs[1,0]-obs[0,0])/2.10, 3.50])
    # The shortened thumbnail makes a pixel of g02 about 3x larger.
    q = 1. if name != 'g02' else 2.8
    uncert = np.array([3.,3.,17.,17.,11.,11.])/q
    def rim(x):
        return np.concatenate([np.linalg.norm(unproject(x,pts,.627,centre)-[z,.430],axis=1)-.424
                              for z,pts in zip((-1.05,1.05), RIM[name])])
    def eq(x):
        diff = project(ref,x,centre)-obs
        return np.r_[(diff/uncert[:,None]).ravel(),rim(x)/.023, (x-init)/[13.,12.,4.,.28,.25,init[5]*.15,3.]]
    result = least_squares(eq, init, bounds=([-32,-18,-7,-.45,.2,90,1.1],[32,30,7,.45,.99,610,20]),loss='soft_l1')
    assert result.success
    x = result.x
    def at(u, out, y):
        return project([(u,out-1.05,y)],x,centre)[0]
    def invert(pixel, plane):
        return unproject(x,[pixel],plane,centre)[0]
    def rounded(v):
        return np.round(v,4).tolist()
    print(name, 'camera', rounded(x))
    for i,pt in enumerate(BASE):
        assert np.linalg.norm(invert(at(*pt),pt[1])-np.array(pt)[[0,2]])<1e-8
    print('rims, cm',rounded(100*rim(x)))
    print('anchor error px', rounded(np.linalg.norm(project(ref,x,centre)-obs,axis=1)))
    i = list(CALIB).index(name)
    residual = []
    for feature,(u,w,y),points in CHECKS:
        du,dy = invert(points[i],w)-[u,y]
        residual.append(math.hypot(du,dy))
    print('check, cm',rounded(100*np.array(residual)))
    points = {}
    for feature,out,line in OUTLINE[name]:
        vertices = np.array([invert(p,out) for p in line])
        points[feature] = rounded(vertices)
        spread = max(np.linalg.norm(invert(p,out+d)-v) for p,v in zip(line,vertices)
                     for d in (-.05,.05))
        print(feature,points[feature],'depth ±5 cm at most %.1f mm' % (1000*spread))
    return {'camera': x.tolist(), 'centre': centre, 'marks': points, 'checks': residual}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--save')
    opt = parser.parse_args()
    result = {name:solve(name) for name in CENTRE}
    errors = [e for car in result.values() for e in car['checks']]
    print('check 18 points, RMS %.2f cm, max %.2f cm' %
          (100*np.sqrt(np.mean(np.square(errors))), 100*max(errors)))
    if opt.save:
        with open(opt.save,'w') as f:
            json.dump(result,f,indent=2)
            f.write('\n')

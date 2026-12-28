"""E233 single-axlebox, side-member and suspension measurements.
Use the original 720 x 480 views, in metres along the image to the right,
across towards the camera and up from the rail. The axle distance is
2.1 m. Mount depths and the nominal unworn tyre diameter are assumptions.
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
    (-.222, 1.082, .593), (.222, 1.082, .593),
]

CALIB = {
    'dt71a': [(125,257),(605,257),(144,346),(589,348),(314,219),(415,218)],
    'tr255': [(162,264),(621,262),(182,346),(597,345),(348,229),(445,227)],
    'tr255a':[(147,257),(608,254),(167,342),(587,338),(332,217),(430,215)]
}
CENTRE = {k:(360,240) for k in CALIB}

RIM = {
    'dt71a':[
        [(51,236),(48,259),(53,289),(68,312),(94,334),(114,342),(145,346),(166,345),(193,336),(218,318)],
        [(501,291),(519,318),(537,332),(567,345),(589,348),(613,346),(636,337),(655,321),(674,293),(685,266)]],
    'tr255':[
        [(102,295),(118,318),(141,334),(164,343),(182,346),(202,346),(226,338),(248,316),(258,300)],
        [(512,291),(528,314),(554,335),(574,343),(596,345),(623,342),(651,331),(667,309),(683,279),(689,248)]],
    'tr255a':[
        [(76,232),(73,257),(79,286),(95,308),(121,328),(143,338),(163,342),(181,341),(206,333),(231,316),(249,287)],
        [(497,279),(510,301),(529,318),(552,332),(579,338),(601,337),(626,329),(650,313),(670,284),(677,255)]]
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
    ('air',(0.,1.28,.871),[(367,155),(390,166),(377,155)]),
    ('central pad',(0.,1.04,.507),[(366,239),(399,245),(379,237)]),
    # On TR255 the extended cab step ends at (84,284). The outer
    # damper attachment behind it is partially covered by the cable.
    ('link L',(-1.267,1.078,.331),[(76,279),(116,283),(102,278)]),
    ('link R',(1.267,1.078,.331),[(654,281),(665,281),(652,275)]),
    ('seat L',(-1.05,1.032,.601),[(127,215),(164,224),(147,214)]),
    ('seat R',(1.05,1.032,.601),[(605,215),(621,223),(608,214)])
]
OUTLINE = {
    'dt71a': [
        ('left axle',1.079,[(99,257),(149,255),(125,233),(125,282)]),
        ('bolts',1.09,[(119,247),(117,262),(131,261)]),
        ('left pivot',1.033,[(237,254),(228,241),(252,263)]),
        ('pad',1.053,[(294,223),(308,192),(423,190),(434,223),(421,238),(307,238)]),
        ('mark',1.03,[(241,187),(270,187),(269,205),(242,205)]),
        ('step',1.37,[(162,138),(162,261),(213,261),(213,138)]),
        ('height',1.08,[(481,131),(482,279)]),
        ('edge',1.02,[(83,214),(94,153),(160,153),(242,179),(299,196),(366,191),(428,195),(569,155),(641,153),(641,212)])
    ],
    'tr255': [
        ('sensor',1.08,[(109,271),(136,233),(166,241),(166,281),(139,281)]),
        ('loop',1.165,[(55,149),(55,266),(69,306),(88,311),(106,295),(115,270)]),
        ('step',1.37,[(86,150),(86,282),(160,281),(160,153)]),
        ('mark',1.03,[(276,196),(304,197),(303,213),(276,213)]),
        ('height',1.085,[(505,148),(505,280)])
    ],
    'tr255a': [
        ('sensor',1.08,[(94,255),(121,228),(148,230),(171,253),(144,279),(117,277)]),
        ('loop',1.165,[(62,136),(30,202),(25,257),(37,293),(55,304),(84,294),(104,260)]),
        ('link',1.095,[(186,143),(186,257),(235,258),(235,143)]),
        ('mark',1.03,[(262,186),(288,187),(287,204),(262,204)]),
        ('height',1.085,[(490,143),(493,275)])
    ],
}


def solve(name):
    centre = CENTRE[name]
    ref = np.array(BASE)-np.array([0.,1.05,0.])
    obs = np.array(CALIB[name])
    init = np.array([0., 2., 0., 0., .55, (obs[1,0]-obs[0,0])/2.10, 3.50])
    uncert = np.array([2.,2.,6.,6.,4.,4.])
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
    # The hose covers the outer pin of TR255. Also report a result
    # excluding the one reading that depends on the visible edge of it.
    visible = [e for k,car in result.items() for i,e in enumerate(car['checks'])
               if (k,CHECKS[i][0]) != ('tr255', 'link L')]
    print('unoccluded 17, RMS %.2f cm, max %.2f cm' %
          (100*np.sqrt(np.mean(np.square(visible))),100*max(visible)))
    if opt.save:
        with open(opt.save,'w') as f:
            json.dump(result,f,indent=2)
            f.write('\n')

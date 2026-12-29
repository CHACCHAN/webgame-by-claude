# Survey of the three diagonal frames and the low hall. All observations are
# in image pixels, without photo data. See docs/realism/cocoon.md.
# fit container, in frontend: "$PY" tools/city/cocoon-fit.py
from math import cos, sin, radians, sqrt
import numpy as np
from scipy.optimize import least_squares

# Map coordinates relative to the centre of the tower. x east, z south.
# The western 26.41 m chord at grade is the most reliable of the three.
X, Z, BASE, HEIGHT = -1183.3, 932.0, 38.6, 203.65
TURN = radians(56.565)
# Width of the western strip (26.41 m) from the packed map. The centre,
# pitch of the facade and extent of the hall use this same survey.
# camera: starting distance, azimuth in the map, focal length in pixels,
# column on the axis, horizon, upward tilt, height above the footprint.
# left/right are edge samples. seam is the fold of the white frame, eye
# the oval high window. The returns bordering the salons are less distinct
# in reflection, so we give those observations 40% weight.

frames = [
    dict(ref="c00", size=(1712, 2500), corner=0, scale=0.5,
         camera=(194, 25, 1700, 868, 2250, 2.2, 1.8),
         top=[(712,484), (918,356)],
         left=[(701,511),(669,659),(647,848),(632,1115),(628,1360),(635,1620),(642,1888),(653,2115)],
         right=[(945,408),(984,516),(1026,689),(1059,923),(1087,1195),(1096,1420),(1095,1650),(1084,1955)],
         eye=[(803,494),(778,499),(744,531),(718,588),(708,656),(716,713),
              (739,730),(760,725),(793,686),(816,619),(824,552),(819,511)],
         hall=[(809,2066),(836,2030),(906,1988),(966,1968),(1046,1958),(1133,1968),(1213,1995),(1261,2027)],
         reveal=[[(892,888),(878,1040),(873,1240),(872,1560),(886,1862),(890,1958)],
                 [(994,889),(1010,1030),(1023,1240),(1036,1560),(1029,1862),(1025,1958)]],
         seam=[(847,867),(838,1245),(842,1620),(854,1931)]),
    dict(ref="c01", size=(719,1110), corner=0, scale=1,
         camera=(228, 42, 946, 363, 1046, 0.2, 1.8),
         top=[(293,145),(411,129)],
         left=[(282,185),(268,256),(253,386),(245,515),(240,666),
               (241,777),(246,875),(252,970),(256,1010)],
         right=[(425,161),(440,220),(454,286),(467,395),(478,509),
                (484,632),(486,741),(483,850),(478,918)],
         eye=[(349,173),(333,180),(317,201),(313,233),(317,272),(331,290),
              (347,287),(369,262),(377,222),(371,191),(362,177)],
         hall=[(415,971),(430,951),(454,933),(478,924),(507,922),(546,927),(577,945),(600,980)],
         reveal=[[(419,488),(421,611),(423,747),(425,903)],[(453,488),(461,611),(465,747),(460,903)]],
         seam=[(408,264),(406,500),(407,690),(410,908)]),
    dict(ref="c02", size=(578,1110), corner=0, scale=1,
         camera=(204, 25, 860, 294, 961, 1, 1.8),
         top=[(231,130),(324,58)],
         left=[(222,149),(210,192),(199,265),(188,348),(184,438),(181,584),(183,725),(191,848)],
         right=[(347,110),(366,177),(381,255),(394,355),(401,480),(405,618),(402,743),(399,836)],
         eye=[(263,131),(248,139),(232,164),(224,195),(223,233),(230,249),
              (240,250),(259,229),(271,202),(276,167),(273,141)],
         hall=[(278,867),(300,853),(328,843),(353,837),(383,836),(417,841),(456,859)],
         reveal=[[(302,345),(294,512),(293,643),(295,770),(301,842)],
                 [(362,345),(377,512),(379,643),(375,770),(370,831)]],
         seam=[(288,345),(280,512),(278,643),(287,842)]),
    dict(ref="c04", size=(1200,1600), corner=1, scale=1.5,
         camera=(486, 159, 1221, 527, 955, 4, 2.8),
         top=[(491,420),(552,411)],
         left=[(484,449),(474,497),(466,555),(459,641),(456,715),(456,820)],
         right=[(567,445),(578,492),(588,558),(594,662),(595,729),(594,820)],
         eye=[(518,442),(506,452),(500,478),(504,501),(516,513),
              (529,501),(534,477),(530,454)],
         hall=[], seam=[(550,502),(546,629),(545,776),(546,863)]),
    dict(ref="c05", size=(2000,1500), corner=1, scale=1, reverse=True,
         camera=(300, 204, 1460, 996, 1120, 8, 0.8),
         top=[(955,145),(1059,186)],
         left=[(932,195),(904,278),(888,371),(875,477),(864,618),
               (861,739),(863,865),(867,975)],
         right=[(1068,213)],
         eye=[(1013,207),(1002,230),(1005,272),(1017,302),(1032,317),
              (1048,320),(1059,295),(1057,253),(1046,229),(1031,213)],
         hall=[(786,1063),(792,1041),(805,1027)],
         reveal=[[(913,472),(896,641),(896,769),(901,934)],[(966,472),(971,641),(975,769),(971,889)]],
         seam=[(970,212),(981,324),(988,489),(992,627),(989,749),(986,870)]),
    dict(ref="c06", size=(940,627), corner=0, scale=1.5,
         camera=(186, 3, 628, 516, 607, 25, 1.5),
         top=[(458,58),(505,1)],
         left=[(445,96),(435,143),(425,208),(419,291),
               (419,379),(421,469),(423,504)],
         right=[(536,51),(559,104),(578,164),(590,231),(600,311)],
         eye=[],
         hall=[(422,526),(429,505),(447,487),(472,474),(504,464),(535,462),(569,466)],
         reveal=[[(494,125),(484,197),(480,279),(482,375),(492,459)],
                 [(538,125),(546,197),(553,279),(556,375),(554,459)]],
         seam=[]),
]


# d is the offset of each of the three flat strips from the axis. Interpolate
# the elliptic profile through its widest section and the ridge.
def depth(h, shape):
    W, over, widest, middle, ridge = shape[:5]
    top = W / sqrt(3) + ridge
    b = HEIGHT - middle + over
    end = sqrt(1 - ((HEIGHT - middle) / b)**2)
    return top + (widest - top) * (np.sqrt(np.maximum(0, 1 - ((h - middle) / b)**2)) - end) / (1 - end)


def frame(h, u, wing, shape):
    a = TURN + wing*2*np.pi/3
    d = depth(h, shape)
    return np.stack((d*cos(a)-u*sin(a), h, d*sin(a)+u*cos(a)), axis=-1)


def projection(points, camera):
    distance, angle, f, cx, horizon, tilt, up, roll, width = camera
    x, y, z = np.moveaxis(points, -1, 0)
    a, p = radians(angle), radians(tilt)
    u, q = x*sin(a)-z*cos(a), distance-x*cos(a)-z*sin(a)
    delta = np.arctan((cx - width/2) * cos(p) / f)
    u, q = u*cos(delta)+q*sin(delta), q*cos(delta)-u*sin(delta)
    scale = f/(q*cos(p)+(y-up)*sin(p))
    s = radians(roll)
    horizontal, m = u*scale - (cx - width/2), -(y-up)*scale/cos(p)
    return np.stack((cx + horizontal*cos(s)-m*sin(s), horizon + m*cos(s)+horizontal*sin(s)), axis=-1)


def distance(obs, curve):
    a = curve[:-1]
    d = np.diff(curve, axis=0)
    q = np.array(obs)[:,None,:]-a
    t = np.clip((q*d).sum(2)/(d*d).sum(1).clip(1e-8),0,1)
    return np.linalg.norm(q-t[:,:,None]*d,axis=2).min(1)


def world(shape):
    # Tower: 6 corners about the axis. The recessed salons do not
    # contribute to the extreme silhouette from these ground locations.
    W = shape[0]
    h = np.linspace(0, HEIGHT, 80)
    edges = np.array([frame(h, u, i, shape) for i in range(3) for u in (W,-W)])
    t = np.linspace(0,2*np.pi,113)
    rings = [frame(shape[5]+shape[7]*np.sin(t),shape[6]*np.cos(t),i,shape) for i in range(2)]
    # Plan axes of the hall from the 38-point outline in the shipping pack.
    dome = ((-1146.75-X, shape[8], 928.98-Z), np.array([16.79, shape[9]-shape[8], 23.41]))
    signed = np.array([[cos(TURN+i*np.pi/3),0,sin(TURN+i*np.pi/3)] for i in [0,0,2,2,4,4]])
    # Behind both folded cheeks the three-storey salons have their own
    # curved glazing. They narrow to a point under the roof.
    cheeks = edges - np.minimum(shape[10], depth(h,shape) - W/sqrt(3))[None,:,None] * signed[:,None,:]
    return edges, rings, dome, cheeks


def observations(info, cam, shell):
    edges, rings, dome, cheeks = shell
    j = info["corner"]
    cam = [*cam,info["size"][0]]
    p = projection(edges, cam)
    e = {"top": (p[2*j:2*j+2,-1] - info["top"]).ravel()}
    for side in ("left", "right", "seam"):
        if not info[side]:
            continue
        x, y = np.array(info[side]).T
        r = np.array([np.interp(y, row[::-1,1], row[::-1,0]) for row in p])
        if side == "seam":
            v = r[2*j+int(not info.get("reverse",False))]
        else:
            v = r.min(0) if side == 'left' else r.max(0)
        e[side] = v-x
    if "reveal" in info:
        centre = j + int(info.get("reverse", False))
        inner = projection(cheeks, cam)
        for i, points in enumerate(info["reveal"]):
            edge = inner[2*centre+1] if i == 0 else inner[2*(centre-1)]
            x, y = np.array(points).T
            e["salon"+str(i)] = np.interp(y, edge[::-1,1],edge[::-1,0])-x
    if info["eye"]:
        e["eye"] = distance(info["eye"],projection(rings[j], cam))
    # Tangent from the fitted eye to the hall. In unit sphere coordinates
    # the points of the tangent circle obey dot(q,point) = 1.
    if info["hall"]:
        d, a, _, _, _, _, y, _, _ = cam
        centre, radii = dome
        eye = np.array([d*cos(radians(a)), y, d*sin(radians(a))])
        q = (eye - centre) / radii
        t = np.linspace(0, 2*np.pi, 90)[:,None]
        n = q / np.linalg.norm(q)
        u = np.array([n[2], 0, -n[0]])
        u /= np.linalg.norm(u)
        v = np.cross(n,u)
        ring = q/q.dot(q) + sqrt(1 - 1/q.dot(q)) * (u*np.cos(t) + v*np.sin(t))
        e["hall"] = distance(info["hall"], projection(centre + ring*radii, cam))
    return e


# Half width, space over the ridge to the end of the ellipse, largest
# offset and its height, extra at the top. Eye centre and half axes,
# hall centre and top, depth of the folded ends. All in metres.
initial = np.array([13.25, 6.5, 24.4, 84., 0.27, 175., 7.1, 15.4, 15., 28.6, 5.9])
lower = [12., .035, 24., 49., -.15, 158., 5., 10., 7., 23., 2.]
upper = [14.5, 110., 30., 100., 3., 182., 8., 18., 17., 31., 9.]


def residual(x, report=False):
    shape = x[:len(initial)]
    shell = world(shape)
    errors = [(shape[2]-24.7)/.20,(shape[0]-13.2)/.10,
              (shape[4]-.5)/.9, (shape[8]-12.)/2]
    for n, info in enumerate(frames):
        j = len(initial)+n*8
        camera = x[j:j+8]
        groups = observations(info,camera,shell)
        if report:
            D,A = camera[:2]
            print(info["ref"],np.round(camera,2), 'eye',np.round([X+D*cos(radians(A)),Z+D*sin(radians(A))],2))
            print("  rms", {k:round(float(np.mean(v*v)**0.5),2) for k,v in groups.items()})
            print("  worst error",round(float(max(np.max(np.abs(v)) for v in groups.values())),2))
        errors.extend(np.concatenate([v*(.4 if k.startswith('salon') else 1) for k,v in groups.items()])*info['scale'])
        errors.extend(((camera[4]-info["camera"][4])/(info["size"][1]*.015),
                       (camera[5]-info["camera"][5])/4, (camera[6]-info["camera"][6])/1.2,camera[7]/.44))
        if info["ref"] == "c06":
            errors.extend(((camera[2]-628)/8,(camera[4]-313.5-camera[2]*np.tan(radians(camera[5])))/2))
        if info["ref"] in ("c04","c05"):
            D, A = camera[:2]
            x0,z0 = (-1618,1053) if info["ref"] == "c04" else (-1432,823)
            errors.extend(((X+D*cos(radians(A))-x0)/1.5, (Z+D*sin(radians(A))-z0)/1.2))
    return np.array(errors)


def verify_mesh(path, solution):
    # Use exactly the fitted cameras again. Do not refit a camera to
    # the mesh under test. Use projected hulls of the actual panel vertices
    # in place of tangents to the ellipsoid in the first fit.
    import json
    from scipy.spatial import ConvexHull
    with open(path, encoding="utf-8") as src:
        models = json.load(src)
    missed = []
    for lod in ("near", "far"):
        m = models[lod]
        shell = tuple(np.array(m[key]) for key in ("edges", "eyes", "hall", "cheeks"))
        for i, info in enumerate(frames):
            camera = solution[11+8*i:19+8*i]
            groups = observations({**info, "hall": []}, camera, shell)
            if info["hall"]:
                q = projection(shell[2], [*camera,info["size"][0]])
                outline = ConvexHull(q).vertices
                groups["hall"] = distance(info["hall"], q[np.r_[outline,outline[:1]]])
            errors = np.concatenate(list(groups.values())) * 1100 / info["size"][1]
            rms = np.sqrt(np.mean(errors**2))
            maximum = np.abs(errors).max()
            print(lod, info["ref"], len(errors), "rms",round(float(rms),2), "max",round(float(maximum),2))
            if not (rms < 6 and maximum < 17):
                missed.append(lod+" "+info["ref"])
                print({key: round(float(np.max(np.abs(v)))*1100/info["size"][1], 2)
                       for key,v in groups.items()})
    if missed:
        raise ValueError("check the mesh at " + ", ".join(missed))


if __name__ == "__main__":
    import sys
    x0 = initial.tolist()
    for info in frames:
        d,a,f,x,y,p,h = info["camera"]
        x0.extend([d,a,f,x,y,p,max(h,1.75),0])
        lower.extend([d*.57,a-16,f*.50,x-86,y-125,-7,max(1.55,h-2),-2])
        upper.extend([d*1.85,a+16,f*2,x+88,y+125,30,h+4,2])
    result = least_squares(residual,x0,bounds=(lower,upper),x_scale='jac',
                           loss="soft_l1", f_scale=1.8,max_nfev=34,ftol=3e-5)
    shape = result.x[:len(initial)]
    print("cost",result.cost,result.nfev, "shape",shape)
    print("profile",np.round(depth(np.array([0,10,30,60,90,120,150,170,180,190,198,202,HEIGHT]),shape),3))
    residual(result.x,True)
    for i, info in enumerate(frames):
        camera = result.x[11+8*i:19+8*i]
        groups = observations(info, camera, world(shape))
        errors = np.concatenate(list(groups.values())) * 1100 / info["size"][1]
        print(info["ref"], "at 1100 px height", len(errors),
              "rms", round(float(np.mean(errors**2)**.5), 2),
              "max", round(float(np.abs(errors).max()), 2))
    if len(sys.argv) == 2:
        verify_mesh(sys.argv[1], result.x)

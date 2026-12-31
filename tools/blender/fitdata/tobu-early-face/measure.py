"""Independent projection of marked parts of the compressed delivery mesh.
In fit after check.cjs: "$PY" .../measure.py "$R/decoded" [3|5].
Only the part names and junctions below select vertices. No photo
measurements or triangulation data participate in vertex selection.
"""
import json
from pathlib import Path
import sys

import numpy as np

sys.dont_write_bytecode = True
import survey as S

TRAINS = {
    'tobu30000': ('a47', 'a46', 'a21', 'a35'),
    'tobu30000-isesaki': ('a18', 'a08'),
    'tobu50000': ('b26', 'b32', 'b21'),
    'tobu50000-isesaki': ('e51', 'e52', 'e42'),
    'tobu50000-tj': ('t35', 't25', 't33'),
}
REAR = {'a08', 'b21', 'e52', 'e42', 't25', 't33'}


class Mesh:
    def __init__(self, name, src):
        self.series = int(name[4])
        self.tj = name.endswith('tj')
        self.p = 'tb_' if self.series == 3 else 't5_'
        self.points = {key: np.asarray(xyz) for key, xyz in src.items()}
        self.marks = {}

    def offset(self, z):
        return z+(.13 if self.tj else .0)

    def near(self, xyz, mat='face'):
        target = np.array((*xyz[:2], self.offset(xyz[2])))
        v = self.points[self.p+mat]
        d = np.linalg.norm(v-target, axis=1)
        i = np.argmin(d)
        assert d[i] < .014, (mat, xyz, round(d[i], 4), v[i])
        return v[i]

    def centre(self, mat, point, half):
        # Centre between outer edges, not the average of samples (the
        # number of vertices differs on the two sides of many parts).
        p = self.points[self.p+mat]
        bounds = (*point[:2], self.offset(point[2]))
        v = p[np.all(np.abs(p-bounds) < half, axis=1)]
        assert len(v) > 2, (mat, point, len(v))
        return (v.min(axis=0)+v.max(axis=0))*.5

    def corner(self, vertical, cross, other=None, mat='face'):
        # Tangent corner definition used for the picture picks. Extend
        # the straight edge to the vertical. Two decoded samples define
        # that edge where it slopes. Use the depth at the upright.
        q = self.near(vertical, mat)
        r = self.near(cross, mat)
        if other:
            a = self.near(other, mat)
            r = r+(q[0]-r[0])/(a[0]-r[0])*(a-r)
        return np.array([q[0], r[1], q[2]])

    def lights(self):
        pair = {}
        for sign, suffix in [(-1, 'R'), (1, 'L')]:
            for mat in ('head', 'tail'):
                p = self.points[self.p+mat]
                pts = p[(sign*p[:, 0] > .45) & (p[:, 2] > 9.4)]
                assert len(pts) > 3
                pair[mat+suffix] = (pts.min(axis=0)+pts.max(axis=0))*.5
        return pair

    def steel(self):
        m = self.marks
        m['top'] = self.near((0., 3.568, 9.787))
        m['grip'] = self.centre('chrome', (.254, 1.494, 9.804), (.028, .064, .037))
        m['knob'] = self.centre('chrome', (.217, 1.917, 9.816), (.064, .021, .022))
        for h, k in [(-1, 'R'), (1, 'L')]:
            m['edge'+k] = self.corner((h*1.292, 3.165, 9.74),
                                      (h*1.098, 3.3615, 9.753), (h*1.013, 3.37, 9.759))
            m['base'+k] = self.corner((h*.474, 2.076, 9.782),
                                      (h*.582, 1.973, 9.779), (h*.6785, 1.977, 9.776))
            m['lcd'+k] = self.corner((h*.376, 3.404, 9.783), (h*.328, 3.452, 9.784))
            m['slot'+k] = self.corner((h*.433, 2.941, 9.783), (h*.221, 3.153, 9.787))
            m['hatch'+k] = self.corner((h*.298, 2.945, 9.765), (h*.225, 3.018, 9.766))
            m['pane'+k] = self.corner((h*.208, 2.857, 9.767), (h*.145, 2.92, 9.767))
            m['paneBase'+k] = self.corner((h*.208, 2.089, 9.767), (h*.145, 2.026, 9.767))
            m['rim'+k] = self.corner((h*.298, 1.161, 9.765), (h*.284, 1.147, 9.766))
            m['closing'+k] = self.corner((h*.433, 1.224, 9.784), (h*.288, 1.079, 9.787))
            m['crank'+k] = self.centre('face', (h*.914, 1.812, 9.783), (.054, .053, .036))
            m['wrist'+k] = self.centre('face', (h*.594, 2.373, 9.789), (.034, .026, .043))
            m['bar'+k] = self.centre('chrome', (h*1.124, 1.716, 9.762), (.10, .023, .038))
            m['step'+k] = self.corner((h*1.219, 1.13, 9.743), (h*1.207, 1.142, 9.747))
            m['lamp'+k] = self.corner((h*1.211, 1.552, 9.746), (h*1.17, 1.593, 9.749))
            m['lampBase'+k] = self.corner((h*.651, 1.371, 9.777), (h*.692, 1.33, 9.775))
            m['post'+k] = self.corner((h*.55, .262, 9.790), (h*.511, .223, 9.794))
            m['beam'+k] = self.corner((h*.626, .264, 9.788), (h*.665, .226, 9.791))
            m['end'+k] = self.corner((h*1.013, .285, 9.776), (h*.966, .237, 9.782))
            for key, x, y, z in (
                    ('lip', .438, 1.294, 9.784), ('skirt', .506, .946, 9.782),
                    ('foot', 1.235, .178, 9.657)):
                m[key+k] = self.near((h*x, y, z))

    def alloy(self, narrow):
        m = self.marks
        m['top'] = self.near((0., 3.61, 9.766))
        for name, y, z in (('jambTop', 3.516, 9.75), ('jambBand', 1.855, 9.77), ('jambBase', 1.105, 9.767)):
            m[name] = self.centre('face', (-.636, y, z), (.009, .009, .015))
        for key, x, y0 in (('doorFoot', -.691, 2.078), ('leftFoot', -.581, 2.078)):
            m[key] = self.corner((x, y0, 9.767), (x+(.021 if x>-.6 else -.021), 2.057, 9.766))
        m['display0'] = self.near((-.492, 3.333, 9.703), 'led')
        m['display1'] = self.near((.448, 3.333, 9.705), 'led')
        m['crank0'] = self.centre('face', (.462, 1.953, 9.799), (.05, .054, .036))
        m['crank1'] = self.centre('face', (1.048, 1.953, 9.748), (.045, .054, .039))
        m['blade0'] = self.centre('black', (-.433, 2.139, 9.787), (.014, .016, .014))
        m['blade1'] = self.centre('black', (.711, 2.097, 9.768), (.014, .016, .014))
        outer = 1.259 if narrow else 1.274
        for h, k in [(-1, 'R'), (1, 'L')]:
            m['step'+k] = self.centre('face', (h*.945, 1.897, 9.751), (.175, .028, .046))
            m['tip'+k] = self.near((h*.49, .919, 9.775))
            m['notch'+k] = self.corner((h*.49, 1.061, 9.775), (h*.441, 1.105, 9.778))
            m['pod'+k] = self.corner((h*outer, 1.487, 9.694), (h*(outer-.017), 1.504, 9.696))
            m['lower'+k] = self.corner((h*outer, 1.289, 9.694), (h*(outer-.128), 1.161, 9.713))
            m['inner'+k] = self.corner((h*.681, 1.376, 9.762), (h*.809, 1.504, 9.751))
            m['shelf'+k] = self.centre('jamb', (h*.662, .876, 9.799), (.051, .018, .018))
            for key, x, y, z in (
                    ('rail', 1.204, .84, 9.846), ('beam', .491, .45, 9.879),
                    ('knee', .603, .358, 9.865), ('post', 1.175, .374, 9.559),
                    ('foot', 1.175, .153, 9.559)):
                m[key+k] = self.near((h*x, y, z))

    def measure(self, name):
        if self.series == 3:
            self.steel()
        else:
            self.alloy(name.endswith('isesaki'))
        self.marks.update({n: p for n, p in self.lights().items() if n.startswith('tail')})
        assert set(self.marks) == set(S.NAMES[self.series])
        return self.marks


def distance(k, q, xy):
    camera = S.cameras[k]
    return np.linalg.norm(camera.project(q)-xy)*camera.mm()*.1


def rms(xs):
    return round(np.mean(np.square(xs))**.5, 2)


def crown_height(k, mesh, narrow):
    # In an oblique photograph the high point of the curved brow need
    # not be at the vehicle centreline. Report its vertical discrepancy
    # at the picked column separately, preserving the full xy error too.
    x, y = S.OBS[k]['top']
    points = []
    width = 1.32 if narrow else 1.335
    stations = [.636*i/6 for i in range(7)]+[.636+(width-.636)*i/6 for i in range(1, 4)]
    for u in [-v for v in stations[:0:-1]]+stations:
        h = 3.610-.067*u*u
        z = 9.789-.059*u*u-.014*(h-2.)
        points.append(S.cameras[k].project(mesh.near((u, h, z))))
    xx, yy = zip(*points)
    assert xx[0] < x < xx[-1]
    return abs(np.interp(x, xx, yy)-y)*S.cameras[k].mm()*.1


def rolled_height(k, mesh):
    # The top pick is also useful as a check on the roof behind it.
    # Intersect its image column with the upper convex envelope of
    # decoded vertices on the central rolled section. A positive value
    # means that the rolled section rises above the mark.
    camera = S.cameras[k]
    x, y = S.OBS[k]['top']
    p = mesh.points[mesh.p+'face']
    pts = p[(abs(p[:, 0]) < 1.07) & (p[:, 1] > 3.36) &
            (p[:, 2] >= mesh.offset(9.36)) & (p[:, 2] < mesh.offset(9.8))]
    chain = []
    for u, v in sorted(set(map(tuple, camera.project(pts)))):
        while len(chain) >= 2:
            (a, b), (c, d) = chain[-2:]
            if (c-a)*(v-d) > (d-b)*(u-c):
                break
            chain.pop()
        chain.append((u, v))
    xx, yy = zip(*chain)
    assert xx[0] < x < xx[-1]
    # A second way to express the discrepancy: project the top mark
    # back onto the nominal end of the flat roof at the vehicle centre.
    # A silhouette can touch the rolled part before this tangent plane.
    eye, ray = camera.ray((x, y))
    plane = mesh.offset(9.68 if mesh.series == 3 else 9.685)
    xyz = eye+ray*((plane-eye[2])/ray[2])
    print('nominal tangent', k, 'x y z m', xyz.round(3))
    return (y-np.interp(x, xx, yy))*camera.mm()*.1


def report(directory, series):
    errors = {True: [], False: []}
    height = []
    rolled = []
    lamps = {'before': [], 'after': []}
    for name, keys in TRAINS.items():
        if int(name[4]) != series:
            continue
        data = json.loads((directory/(name+'.glb.json')).read_text())
        for i in (0, 1):
            stock, current = [Mesh(name, data[i][part]) for part in lamps]
            points = current.measure(name)
            print(name, 'rear' if i else 'front', 'lamp centres', {k: v.round(4).tolist()
                  for k, v in current.lights().items() if k.endswith('R')})
            for k in keys:
                if i != (k in REAR):
                    continue
                d = {n: distance(k, points[n], p) for n, p in S.OBS[k].items()}
                errors[k in S.TRAIN[series]].extend(d.values())
                worst = max(d, key=d.get)
                print(k, len(d), 'RMS cm', rms(list(d.values())), 'max', worst, round(d[worst], 2))
                if 'top' in d:
                    rolled.append(rolled_height(k, current))
                    print('rolled', k, 'signed height cm', round(rolled[-1], 2))
                if series == 5:
                    height.append(crown_height(k, current, name.endswith('isesaki')))
                    print('brow', k, 'height cm', round(height[-1], 2))
                for tag, mesh in zip(lamps, (stock, current)):
                    for n, v in mesh.lights().items():
                        xy = S.OBS[k].get(n)
                        if n.startswith('head'):
                            xy = S.clicks.OBS[k].get(k[0]+'beam_'+n[-1])
                        if xy is not None:
                            lamps[tag].append(distance(k, v, xy[:2]))
    for train, errs in errors.items():
        print(series, 'measured' if train else 'other views', len(errs), 'RMS cm', rms(errs))
    print(series, 'rolled vertical', len(rolled), 'RMS cm', rms(rolled))
    if height:
        print('brow vertical', len(height), 'RMS cm', rms(height))
    for tag, errs in lamps.items():
        print(series, 'lamps', tag, len(errs), 'RMS cm', rms(errs))


if __name__ == '__main__':
    for family in ([int(sys.argv[2])] if len(sys.argv)>2 else [3, 5]):
        report(Path(sys.argv[1]), family)

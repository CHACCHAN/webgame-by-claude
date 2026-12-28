"""Compare the positions in the actual compressed GLBs, independently
of the triangulation of the photographic points. Run after check.cjs.
Only the model station list below selects vertices. The image observations
are used exclusively for projection errors. Distances are in camera-plane
centimetres at the nose, not measured manufacturing tolerances.
"""
from pathlib import Path
import sys
import json

sys.dont_write_bytecode = True
import numpy as np
import survey as S


class Mesh:
    def __init__(self, series, data):
        self.series = series
        self.src = {k: np.asarray(v) for k, v in data.items()}
        self.pts = {}

    def verts(self, mat):
        return self.src[f't{self.series}_{mat}' if not mat.startswith('tu_') else mat]

    def at(self, name, mat, x, y, z=None, *, box=None):
        p = self.verts(mat)
        if z is None:
            p = p[p[:, 2] > 9.68]
        sel = [x, y] if z is None else [x, y, z]
        dist = np.linalg.norm(p[:, :len(sel)]-sel, axis=1)
        if box is not None:
            if isinstance(box, tuple):
                v = p[np.all(np.abs(p[:, :2]-sel) < box, axis=1)]
            else:
                v = p[dist < box]
            assert len(v) > 3, (name, mat, len(v))
            q = (v.min(axis=0)+v.max(axis=0))*.5
        else:
            assert dist.min() < .019, (name, mat, np.round(dist.min(), 4), p[dist.argmin()])
            q = p[dist.argmin()]
            if mat == 'cab_glass':
                q = p[np.argmin(dist - .002*p[:, 2])]
        self.pts[name] = q

    def pane(self, name, a, b, c, d, top, bottom):
        # Cut edge, outer surface. Select the right sheet of the two
        # using the local z maximum. The rubber extends 12 mm inward.
        p = self.verts('cab_glass')
        for i, xy in enumerate(((a, top), (b, top), (c, bottom), (d, bottom))):
            candidates = p[np.linalg.norm(p[:, :2]-xy, axis=1) < .002]
            assert len(candidates) >= 2, (name, i, xy, candidates)
            self.pts[name+str(i+1)] = candidates[np.argmax(candidates[:, 2])]

    def place(self):
        if self.series == 8:
            self.at('top', 'cab_glass', 0., 3.545)
            self.at('hatch', 'face', -1.318, 3.114)
            self.at('side', 'face', -.523, 3.114)
            self.at('hinge', 'face', -.523, 1.122)
            self.at('baseDoor', 'face', -1.318, 1.121)
            self.pane('pane', -1.220857, -.582, -1.090771, -.582, 3.099, 1.785)
            self.pane('glass', -.476, 1.213857, -.476, 1.107135, 3.099, 2.021)
            self.at('crank', 'frame', .511, 1.832, box=.024)
            self.at('blade', 'frame', 1.048, 2.392, box=.017)
            self.at('crossing', 'face', 0., 1.486)
            for s, k in [(-1, 'R'), (1, 'L')]:
                self.at('peak'+k, 'cab_glass', s*1.117, 3.474)
                self.at('brow'+k, 'cab_glass', s*1.258, 3.37)
                self.at('tail'+k, 'tail', s*.83, 3.321, box=.099)
                self.at('sign'+k, 'frame', s*.646, 3.164)
                self.at('colour'+k, 'face', s*.532, 1.392)
                self.at('belt'+k, 'skirt', s*1.002, 1.111)
                self.at('recess'+k, 'skirt', s*.496, 1.072)
                self.at('return'+k, 'skirt', s*.582, .904)
                for name, x, y, z in [('fin',1.146,.607,9.884), ('fold',1.198,.35,9.737),
                                      ('keel',.94,.202,10.049), ('split',.646,.195,10.158)]:
                    self.at(name+k, 'skirt', s*x, y, z)
        else:
            self.at('top', 'cab_glass', 0., 3.515)
            self.at('hatch', 'face', -.728, 3.472)
            self.at('edge', 'face', 0., 3.472)
            self.at('lintel', 'jamb', -.711, 3.071)
            self.at('returnSide', 'jamb', -.008, 3.071)
            self.at('hinge', 'face', -.728, 1.117)
            self.at('baseDoor', 'face', 0., 1.117)
            self.pane('pane', -.654, -.052, -.654, -.052, 2.944, 2.07)
            self.pane('glass', .052, 1.228952, .052, 1.244, 2.906, 2.07)
            for i, xy in enumerate(((.121,3.15),(1.081,3.15),(.121,2.964),(1.081,2.964))):
                self.at('sign'+str(i+1), 'led', *xy)
            self.at('crank', 'frame', .907, 1.901, box=.024)
            self.at('blade', 'frame', .464, 2.221, box=.017)
            for i, x in enumerate((-1.101,-.767,.072,.688,1.015,1.257)):
                self.at('grip'+str(i+1), 'face', x, 1.886, box=.011)
            for s, k in [(-1, 'R'), (1, 'L')]:
                self.at('peak'+k, 'cab_glass', s*1.199, 3.442)
                self.at('tail'+k, 'tail', s*.936, 3.353, box=.11)
                self.at('amber'+k, 'face', s*.4795, 3.353, box=(.158, .020))
                self.at('recess'+k, 'skirt_bar', s*.82, 1.081)
                self.at('bolt'+k, 'tu_light', s*.80, .983, box=.099)
                for name, x, y, z in [('fold',1.121,.741,9.928), ('keel',.462,.232,10.147),
                                      ('split',1.121,.232,9.94)]:
                    self.at(name+k, 'white', s*x, y, z)
        assert set(self.pts) == set(S.NAMES[self.series])
        return self.pts


def report(directory, family):
    data = json.loads((directory / f'tobu{family}0000.glb.json').read_text())
    ends = [Mesh(family, d['after']).place() for d in data]
    rear = {'b01','b02','b03','b08','c02','p78','r002'}
    print('family', family)
    errors = []
    detail = {}
    for group in [S.TRAIN[family], S.CHECK[family]]:
        group_err = []
        for k in group:
            pts = ends[int(k in rear)]
            delta = {n: np.linalg.norm(S.bias(k,n,pts[n])) for n in S.OBS[k]}
            values = list(delta.values())
            worst = max(delta, key=delta.get)
            print(k, len(values), 'RMS', round(np.sqrt(np.mean(np.square(values))),2),
                  'max', worst, round(delta[worst],2))
            group_err.extend(values)
            for name, value in delta.items():
                detail.setdefault(name, []).append(value)
        print('subset', len(group_err), 'RMS', round(np.sqrt(np.mean(np.square(group_err))),2),
              'max', round(max(group_err),2))
        errors.extend(group_err)
    print('all', len(errors), 'RMS', round(np.sqrt(np.mean(np.square(errors))),2))
    print('RMS per point')
    for name, values in sorted(detail.items()):
        print(name, round(np.sqrt(np.mean(np.square(values))),2), ends[0][name].round(4))


if __name__ == '__main__':
    for series in (8, 9):
        report(Path(sys.argv[1]), series)

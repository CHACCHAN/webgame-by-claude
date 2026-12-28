"""Project the actual meshopt-decoded cab, keeping both camera and marks
fixed. Selection uses model stations only. Blueprints are not available.
Results are lengths on a plane at the cab, not tolerances of real parts.
"""
from pathlib import Path
import sys
import json

sys.dont_write_bytecode = True
import survey as Q
import numpy as np
sys.path.insert(0, str(Q.HERE.parents[1] / 'parts'))
import shape_n1000 as S


class Cab:
    def __init__(self, data):
        self.src = {k: np.asarray(v) for k, v in data.items()}
        self.pts = {}

    def get(self, mat):
        return self.src[mat if mat.startswith('cp_') else 'kb_'+mat]

    def nearest(self, mat, x, y, z=None, limit=.003):
        p = self.get(mat)
        sel = [x, y] if z is None else [x, y, z]
        d = np.linalg.norm(p[:, :len(sel)]-sel, axis=1)
        assert d.min() < limit, (mat, sel, p[d.argmin()], d.min())
        return p[d.argmin()]

    def box(self, mat, x, y, dx, dy, z=8.):
        p = self.get(mat)
        v = p[(np.abs(p[:, 0]-x) < dx) & (np.abs(p[:, 1]-y) < dy) & (p[:, 2] >= z)]
        assert len(v) >= 4, (mat, x, y, dx, dy, z, v)
        return (v.min(axis=0)+v.max(axis=0))*.5

    def strip(self, mat, x, y, w, lift):
        return np.mean([self.nearest(mat, *S.at(x+i*w/2, y, lift)) for i in (-1, 1)], axis=0)

    def place(self):
        a, p = self.nearest, self.pts
        p['crown'] = a('red', *S.at(0., S.ROOF, -.158))
        p['brow'] = a('under', *S.at(0., 3.531))
        p['edge'] = a('letter', *S.at(0., 3.466, .004))
        p['leafTop'] = self.strip('letter', S.LEAF, 3.514, .012, .004)
        p['leafMid'] = self.strip('face', S.LEAF, S.SILL, .008, .025)
        p['leafMark'] = self.strip('face', S.LEAF, S.FOOT, .008, .025)
        p['hingeTop'] = self.strip('letter', S.HINGE, S.SILL, .0052, .027)
        for tag, x in [('leaf', S.LEAF), ('hinge', S.HINGE)]:
            p[tag+'Foot'] = self.strip('letter', x, 1.155, .009, .004)
        # Use the lip of the black gasket. Ignore the 3 mm of glass below it.
        for label, x, y in [('glass', -.544, 2.075), ('pane', -.414, 2.064)]:
            v = self.get('letter')
            top = v[(np.abs(v[:, 0]-x) < .001) & (v[:, 1] > 3.40)]
            assert len(top) >= 2
            p[label+'Top'] = top[np.argmax(top[:, 2])]
            p[label+'Bottom'] = a('letter', *S.at(x, y, .004))
        for prefix, (_, x, w, h) in zip(('duty', 'type', 'route'), S.SIGNS):
            p[prefix+'A'] = a('led', *S.at(x-w/2, S.SIGN_Y+h/2, -.053))
            p[prefix+'B'] = a('led', *S.at(x+w/2, S.SIGN_Y-h/2, -.053))
        # First digit's left tips and the highest and lowest point
        # on the final 0 (the cover itself has no texture).
        for k, dy in [('oneTip', .139), ('oneBase', -.139), ('endTop', .139), ('endBase', -.139)]:
            x = .230+.45*dy if k.startswith('one') else 1.0295+.40*dy
            p[k] = a('face', *S.at(x, 1.873+dy, .025))
        for i, k in [(-1, 'R'), (1, 'L')]:
            p['bandBase'+k] = a('face', *S.at(i*(1.372-S.COVER_RADIUS), S.FOOT, .025))
            p['outside'+k] = np.mean([a('red', *S.at(i*1.1325, 1.354+t, .004)) for t in (-.008, .008)], axis=0)
            p['marker'+k] = self.box('sidelamp', i*S.MARKER[0], 1.354, .04, .07)
            p['red'+k] = self.box('tail', i*S.TAIL[0], 1.354, .03, .06)
            # The rounded openings are measured at the virtual
            # intersection of the two straight portions. Interpolate z.
            x = i*.338
            tangent = a('red', *S.at(x, 1.017))
            p['notchEnd'+k] = a('red', *S.at(x, S.BASE))
            p['notchTop'+k] = np.array([tangent[0], a('red', *S.at(i*.285, 1.070))[1],
                                         2*tangent[2]-p['notchEnd'+k][2]])
            def skirt(x, y):
                return a('skirt', i*x, y, S.skirt_z(i*x, y))
            p['mouthTop'+k] = skirt(.64, S.TOP)
            tangent = skirt(.64, .452)
            y = skirt(.55, .362)[1]
            slope = (p['mouthTop'+k][2]-tangent[2])/(S.TOP-.452)
            p['mouthBase'+k] = np.array([tangent[0], y, tangent[2]-(.452-y)*slope])
            p['bottom'+k] = skirt(.433, S.PILOT)
            p['fold'+k] = skirt(1.054, S.PILOT)
            p['slash'+k] = skirt(1.243, S.skirt_floor(1.243))
            p['latch'+k] = self.box('sill', i*1.139, .836, .045, .026, 8.39)
            p['bolt'+k] = self.box('sill', i*1.139, .386, .045, .026, 8.39)
            p['vent'+k] = self.box('cp_steel', i*.5104, .848, .063, .102, 8.642)
        # Tangencies of the curved cover. The projected silhouette
        # in a high-angle photo may be further forward on the radius.
        for key, y in [('roller', .621), ('rollerBase', .439)]:
            v = self.get('cp_cover')
            rim = v[np.abs(v[:, 1]-y) < .002]
            z = np.max(rim[:, 2])
            p[key] = np.mean(rim[rim[:, 2] > z-.001], axis=0)
        assert set(p) == set(Q.NAMES)
        return p


def rms(d):
    return float(np.sqrt(np.mean(np.square(d))))


def details(p, keys):
    for n in Q.NAMES:
        d = np.array([Q.bias(k, n, p[n]) for k in keys if n in Q.OBS[k]])
        print(n, p[n].round(4), 'mean xy', d.mean(axis=0).round(2),
              'RMS', round(rms(np.linalg.norm(d, axis=1)), 2))


def main(file):
    for i, data in zip((0, 2), json.loads(Path(file).read_text())):
        print('car', i)
        p = Cab(data['after']).place()
        old = {k: np.array(v) for k, v in data['before'].items()}
        assert len(old) == 25
        for label, pts in [('before', old), ('after', p)]:
            err = [np.linalg.norm(Q.bias(k, n, pts[n])) for k in Q.CHECK for n in old if n in Q.OBS[k]]
            print('common', label, len(err), 'RMS cm', round(rms(err), 2))
        if i == 0:
            details(p, Q.CHECK)
        for keys in (Q.TRAIN, Q.CHECK):
            Q.report(p, keys)


if __name__ == '__main__':
    main(sys.argv[1])

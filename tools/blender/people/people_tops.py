"""
The tops as the game draws them: a settled pattern (people_cut.py) cut into tubes, with what is sewn on it (collar, lapels,
the shirt and tie in a jacket's opening, a hood) and what is painted on it (seams, buttons, pockets, ribs). Marks are laid
out on the pattern (`Q`, where the cloth was cut) and so follow its folds.
"""
import math

import numpy as np

import people_body as B
import people_cut as C
import people_kit as K
import people_lay as L
from people_cut import BACK, FRONT, HOLE, LOW, NECK, SLEEVE, SUB, UNDER
from people_fit import blur, unit
from people_ink import BONE, CLASS, Ink, arm_weights, body_weights, line, loose, noise, shares, within

SOLE = B.SOLE
step = K.step
NF, NU, NB, NH, NL, NS, NA = (n * SUB for n in (FRONT, UNDER, BACK, HOLE, LOW, SLEEVE, NECK))
HALF = NF + NU + NB

#: which rows and columns of the net each level keeps
_F = [list(range(0, NF + 1, 3)), [0, 6, 12, 18, 27, 33], [0, 15, 33], [0, 33]]
_U = [list(range(NF, NF + NU + 1, 3)), [NF, NF + 9, NF + 18], [NF, NF + 18], [NF, NF + 18]]
_H = [list(range(0, NH + 1, 3)), [0, 6, 12, 21, 27], [0, 12, 27], [0, 27]]
_LOW = [list(range(0, NL + 1, 3)), [0, 6, 15, 24, 33, 42, 51, 60, 72], [0, 24, 48, 72], [0, 36, 72]]
_SL = [list(range(0, NS + 1, 3)), [0, 3, 9, 18, 27, 36, 45, 54, 63, 72], [0, 9, 27, 48, 72], [0, 36, 72]]


def _half(l):
    """a half ring's columns from the middle of the front to the middle of the back"""
    back = [HALF - k for k in _F[l][::-1]]
    return sorted(set(_F[l] + _U[l] + back))


def _round(l):
    h = _half(l)
    return h + [2 * HALF - k for k in h[-2::-1]]


COLUMNS = {
    'low': [_round(l) for l in range(4)],
    'front_l': _F, 'front_r': [[NF - k for k in f[::-1]] for f in _F],
    'back': [[NB - k for k in f[::-1]] + [NB + k for k in f[1:]] for f in _F],
    'sleeve': [[NH - k for k in h[::-1]] + [NH + k - NF for k in u[1:-1]] + [NH + NU + k for k in h] for h, u in zip(_H, _U)],
    'collar': [[0, 2, 4, 6, 9, 12, 14], [0, 4, 6, 12, 14], [0, 4, 12], [0, 14]],
    'under': [[0, 2, 4, 6, 9, 12, 14], [0, 4, 6, 14], [0, 14], [0, 14]],
    'bib': [list(range(0, 37, 3)), list(range(0, 37, 6)), [0, 18, 36], [0, 36]],
    'arm': [list(range(0, 41, 4)), [0, 8, 16, 24, 32, 40], [0, 13, 27, 40], [0, 13, 27, 40]],
}
ROWS = {
    'low': _LOW, 'front_l': _H, 'front_r': _H, 'back': _H, 'sleeve': _SL,
    # (closer where a shirt's collar ends in its points)
    'collar': [[0, 1, 2, 4, 6, *range(9, 112, 3), 114, 116, 118, 119, 120], [0, 2, 7, 15, 25, 36, 48, 60, 72, 84, 95, 105, 113, 118, 120], [0, 5, 25, 60, 95, 115, 120], [0, 60, 120]],
    'under': [[0, 1, 2, 4, 6, *range(9, 64, 3), 66, 68, 70, 71, 72], [0, 1, 4, 10, 20, 36, 52, 62, 68, 71, 72], [0, 36, 72], [0, 72]],
    'bib': [list(range(0, 43, 3)), list(range(0, 43, 7)), [0, 21, 42], [0, 42]],
    'arm': [list(range(0, 41, 4)), [0, 10, 20, 30, 40], [0, 20, 40], [0, 40]],
}
SIZES = {'low': (448, 208), 'front_l': (112, 104), 'front_r': (112, 104), 'back': (208, 104), 'sleeve': (176, 224), 'collar': (48, 256), 'under': (40, 160), 'bib': (144, 176), 'arm': (64, 96)}

#: the collar: kind, how far it stands up, how far from the neck's seam its leaf ends (behind, at the ends: a shirt's is folded down
#: over its stand and ends just below the seam), the lapel's greatest width
COLLARS = {
    'suit': ('lapel', .025, .036, .044, .078), 'coat': ('lapel', .036, .056, .060, .092), 'jacket': ('lapel', .024, .036, .038, .062), 'wcoat': ('lapel', .032, .058, .062, .092),
    'shirt': ('shirt', .034, .013, .056, 0), 'oxford': ('shirt', .032, .014, .060, 0), 'blouse': ('shirt', .024, .013, .043, 0),
    'tee': ('band', .016, 0, 0, 0), 'knit': ('band', .022, 0, 0, 0), 'crop': ('band', .034, 0, 0, 0), 'hoodie': ('hood', .050, .150, .030, 0), 'parka': ('hood', .060, .165, .040, 0), 'blouson': ('stand', .046, 0, 0, 0),
}


#: how far a shirt collar's points stand apart: aside for each m they reach down
LEAN = .30


#: m that the neck's opening comes in at each side
GATHER = {'m': .0125, 'w': .0100}
#: how much of the even ease is left: (trunk, sleeve)
SLIM = {
    'knit': (.50, .50), 'crop': (.60, .52), 'cardigan': (.60, .55), 'hoodie': (.52, .55), 'blouson': (.55, .55), 'parka': (.62, .62), 'tee': (.52, .62),
    'shirt': (.62, .62), 'oxford': (.52, .60), 'blouse': (.82, .66), 'suit': (.80, .80), 'coat': (.72, .74), 'jacket': (.85, .82),
}
#: m from the hips to a ribbed hem over the trousers
RIBBED = {'m': .019, 'w': .015}
#: m a coat's hem comes in at each side: it stood out like a bell, and a coat hangs
HANGS = {'m:coat': .026, 'w:coat': .030, 'm:parka': .010}


class Settled:
    """a top as the solver left it"""

    def __init__(self, name, folder):
        d = np.load(f'{folder}/{name.replace(":", "-")}.npz')
        self.name, self.sex, self.kind = name, name.split(':')[0], name.split(':')[1]
        self.cut = C.Top(name)
        self.v, self.q, self.Q = d['v'], d['q'], d['cut']
        self.parts, self.t = {k[5:]: d[k] for k in d.files if k.startswith('part_')}, self.cut.t
        self.skin = C.kept(f'whole-{self.sex}', lambda: B.body(self.sex, .006))
        self.iron()
        self.slim()
        self.level()
        self.gather()
        # (whatever way the net was wound: outwards)
        for tag, side in (('l', 1), ('r', -1)):
            ids = self.parts['sleeve_' + tag]
            m = np.zeros(len(self.v), bool)
            m[ids] = True
            f = m[self.q].all(1)
            mid = self.v[ids].mean(1)
            row = np.zeros(len(self.v), int)
            row[ids] = np.arange(len(ids))[:, None]
            a = self.v[self.q[f]]
            n = np.cross(a[:, 2] - a[:, 0], a[:, 3] - a[:, 1])
            if np.sum(n * (a.mean(1) - mid[row[self.q[f]].min(1)])) < 0:
                self.q[f] = self.q[f][:, ::-1]
        self.n = L.normals(self.v, self.q)
        self.skin_mesh = self.skin.mesh()
        self.rays = K.Rays(self.v, self.q)
        self.ao = None
        self.extra = []

    def iron(self):
        """
        Where the arms come down the trunk's cloth is pushed together, and the net lays that into even ripples three of its threads wide:
        ribs all down a back in the light of a lamp overhead. What is narrower than a hand's breadth goes; the drapes stay.
        """
        from scipy.sparse import coo_matrix
        from scipy.spatial import cKDTree
        ids = np.unique(np.concatenate([self.parts[k + tag].ravel() for tag in 'lr' for k in ('low_', 'front_', 'back_')]))
        q, wide = self.Q[ids], .0115
        near = cKDTree(q).sparse_distance_matrix(cKDTree(q), 3 * wide, output_type='coo_matrix')
        near = coo_matrix((np.exp(-.5 * (near.data / wide) ** 2), (near.row, near.col)), shape=near.shape).tocsr()
        near = near.multiply(1 / np.asarray(near.sum(1))).tocsr()
        # (at a hem or an opening its edge would shrink back: there it is the way from the cut that is evened out)
        v = self.v[ids]
        edge = step(.0025, .006, np.linalg.norm(near @ q - q, axis=1))[:, None]
        soft = near @ v * (1 - edge) + (q + near @ (v - q)) * edge
        self.v = self.v.copy()
        self.v[ids] += (soft - v) * (.80 + .15 * step(.02, -.05, v[:, 2] - np.median(v[:, 2])))[:, None]
        if self.t.get('belt'):
            # (and whatever is under the trousers' edge is inside them)
            ys, mid, skin = C.girths(self.sex)
            p = self.v[ids]
            c = np.interp(p[:, 1], ys, mid)
            r, th = np.hypot(p[:, 0], p[:, 2] - c), np.arctan2(p[:, 0], p[:, 2] - c)
            most = self.cut._bilinear(ys, C.THETA, np.hstack([skin, skin[:, :1]]), p[:, 1], th) - .0025 + 2.6 * np.clip(p[:, 1] - self.t['belt'] + .003, 0, 1)
            k = np.minimum(1, most / np.maximum(r, 1e-6))
            self.v[ids] = np.stack([p[:, 0] * k, p[:, 1], c + (p[:, 2] - c) * k], -1)

    def slim(self):
        """
        The solver's cloth stands off the body as a foil would: it does not know its own softness, and everybody looked padded. The even
        part of what stands off is taken in (`SLIM`: trunk, sleeve), the folds stay as deep as they fell.
        """
        from scipy.sparse import coo_matrix
        from scipy.spatial import cKDTree
        kt, ks = SLIM.get(self.name, SLIM.get(self.kind, (.70, .70)))
        ys, mid, skin = C.girths(self.sex)
        S = self.cut.stand
        rings = np.concatenate([self.Q[self.parts['sleeve_' + t][0, :-1]] for t in 'lr'])
        ids = np.unique(np.concatenate([self.parts[k + tag].ravel() for tag in 'lr' for k in ('low_', 'front_', 'back_')]))
        p, q, wide = self.v[ids], self.Q[ids], .035
        near = cKDTree(q).sparse_distance_matrix(cKDTree(q), 2.2 * wide, output_type='coo_matrix')
        near = coo_matrix((np.exp(-.5 * (near.data / wide) ** 2), (near.row, near.col)), shape=near.shape).tocsr()
        near = near.multiply(1 / np.asarray(near.sum(1))).tocsr()
        c = np.interp(p[:, 1], ys, mid)
        r, th = np.hypot(p[:, 0], p[:, 2] - c), np.arctan2(p[:, 0], p[:, 2] - c)
        # (it hangs from the breast: what the body draws in under it is not the cloth's ease)
        env = np.stack([C.hull_line(ys, skin[:, k]) for k in range(skin.shape[1])], -1)
        off = r - self.cut._bilinear(ys, C.THETA, np.hstack([env, env[:, :1]]), np.clip(p[:, 1], ys[0], ys[-1]), th)
        even = near @ np.maximum(off, 0)
        pit = S['shoulder'][1] - .10
        # (at the hem the thighs need their room at every step)
        w = step(pit + .02, pit - .10, p[:, 1]) * (.45 + .55 * step(S['hip'][1] - .06, S['hip'][1] + .14, p[:, 1])) * step(.02, .09, cKDTree(rings).query(q)[0])
        if self.t.get('belt'):
            w = w * step(self.t['belt'], self.t['belt'] + .06, p[:, 1])
        in_ = np.minimum(even * (1 - kt) * w, np.maximum(off - .011, 0))
        if self.t.get('rib'):
            # (a ribbed hem holds on to the hips, and what hangs over it is caught there: without that a jumper stood out like a bell)
            low = np.concatenate([self.v[self.parts['low_' + t]].min(0) for t in 'lr'])
            hem = float(np.median(low[:, 1]))
            hold = step(hem + self.t['rib'] + .085, hem + self.t['rib'] * .55, p[:, 1])
            ahead = .5 + .5 * np.cos(th)
            in_ = np.maximum(in_, np.maximum(off - (RIBBED[self.sex] + .007 * ahead), 0) * hold * (.92 - .08 * ahead))
        if self.name in HANGS:
            in_ = in_ + HANGS[self.name] * np.sin(th) ** 2 * step(S['hip'][1] + .10, p[:, 1].min() + .06, p[:, 1])
        k = (r - in_) / np.maximum(r, 1e-6)
        self.v = self.v.copy()
        self.v[ids] = np.stack([p[:, 0] * k, p[:, 1], c + (p[:, 2] - c) * k], -1)
        for tag, side in (('l', 1), ('r', -1)):
            G = self.parts['sleeve_' + tag]
            p = self.v[G]
            J = [S[n] * (side, 1, 1) for n in ('shoulder', 'elbow', 'wrist', 'hand')]
            best, at = np.full(p.shape[:2], 9.0), np.zeros_like(p)
            for a, b in zip(J[:-1], J[1:]):
                t = np.clip(np.sum((p - a) * (b - a), -1) / np.sum((b - a) ** 2), 0, 1)
                o = a + (b - a) * t[..., None]
                d = np.linalg.norm(p - o, axis=-1)
                at, best = np.where((d < best)[..., None], o, at), np.minimum(best, d)
            off = np.maximum(self.skin.at(p), 0)
            even = blur(off[:, :-1], 3, 5)
            even = np.hstack([even, even[:, :1]])
            v = np.linspace(0, 1, len(G))[:, None]
            in_ = np.minimum(even * (1 - ks) * step(.03, .34, v), np.maximum(off - .006, 0)) if self.t['end'] > 1.5 else np.minimum(even * (1 - ks) * step(.05, .7, v), np.maximum(off - .006, 0))
            self.v[G[1:]] = (at + (p - at) * ((best - in_) / np.maximum(best, 1e-6))[..., None])[1:]

    def level(self):
        """a short sleeve's hem goes straight round the arm: the solver had it 10 cm higher on the inside, in a notch, as if torn"""
        if self.t['end'] > 1.5:
            return
        S = self.cut.stand
        for tag, side in (('l', 1), ('r', -1)):
            G, a, b = self.parts['sleeve_' + tag], S['shoulder'] * (side, 1, 1), S['elbow'] * (side, 1, 1)
            along = unit(b - a)
            d = (self.v[G] - a) @ along
            by = (d[-1].mean() + .012 - d[-1]) * .85
            q = np.clip((d - d[0]) / np.maximum(d[-1] - d[0], .02), 0, 1)
            self.v[G] = self.v[G] + (by * q ** 1.4)[..., None] * along

    def gather(self):
        """the opening round the neck comes in to the neck that is drawn: it is slimmer across than the one the cloth was laid round"""
        p = self.parts
        rim = np.concatenate([np.r_[p['front_' + t][-1, :NA + 1], p['back_' + t][-1, :NA + 1]] for t in 'lr'])
        ids = np.unique(np.concatenate([p[k + t].ravel() for t in 'lr' for k in ('front_', 'back_')]))
        from scipy.spatial import cKDTree
        w = 1 - step(.0, .085, cKDTree(self.Q[rim]).query(self.Q[ids])[0])
        v, c = self.v[ids], self.cut.stand['neck'][2] + .010
        across = np.abs(v[:, 0]) / np.maximum(np.hypot(v[:, 0], v[:, 2] - c), 1e-6)
        by = GATHER[self.sex] * w * step(.35, .95, across)
        # (up the slope of the shoulder, as it goes)
        self.v[ids] = v + np.stack([-np.sign(v[:, 0]) * by, .55 * by, 0 * by], -1)

    def grid(self, tube):
        """a tube's points on the net (rows × columns)"""
        p = self.parts
        if tube == 'low':
            return np.hstack([p['low_l'], p['low_r'][:, -2::-1]])
        if tube == 'front_l':
            return p['front_l']
        if tube == 'front_r':
            return p['front_r'][:, ::-1]
        if tube == 'back':
            return np.hstack([p['back_l'][:, ::-1], p['back_r'][:, 1:]])
        return p['sleeve_l']

    def lit(self):
        """how open every point of the cloth is, among what is sewn on and the body"""
        self.ao = L.shade(self.v, self.n, [(self.v, self.q), self.skin_mesh, *self.extra])
        # (an arm that hangs beside the trunk is elsewhere the next moment: its shade is not in the trunk's cloth, or it stays there
        # as a stain with a light spot in it where the two touched)
        arm = np.zeros(len(self.v), bool)
        for tag in 'lr':
            G = self.parts['sleeve_' + tag]
            arm[G[int(.24 * len(G)):]] = True
        ids = np.unique(np.concatenate([self.parts[k + t].ravel() for t in 'lr' for k in ('low_', 'front_', 'back_')]))
        v, q = self.skin_mesh
        J = [self.cut.stand[n] for n in ('shoulder', 'elbow', 'wrist', 'hand')]
        p, bare = v * np.where(v[:, :1] < 0, -1, 1) ** np.array([1, 0, 0]), np.zeros(len(v), bool)
        for k, (a, b) in enumerate(zip(J[:-1], J[1:])):
            t = np.sum((p - a) * (b - a), -1) / np.sum((b - a) ** 2)
            bare |= (t > (.3 if k == 0 else -.1)) & (t < (1.1 if k < 2 else 9)) & (np.linalg.norm(p - a - (b - a) * np.clip(t, 0, 2)[:, None], axis=-1) < .085)
        rest = [(self.v, self.q[~arm[self.q].any(1)]), (v, q[~bare[q].any(1)]), *(self.extra[:-1] if self.t['end'] < 1.5 else self.extra)]
        self.ao[ids] = L.shade(self.v[ids], self.n[ids], rest)

    def lifted(self):
        """how much of each point goes with the arm: at the armhole as the sleeve that is sewn there, over the panels less and less"""
        cls, b, w = arm_weights(self.sex)(np.abs(self.v) * (1, 0, 0) + self.v * (0, 1, 1))
        chest = np.where(b == 31, w, 0).sum(1)
        self.lift = np.full(len(self.v), -1.0)
        for tag in 'lr':
            ring = self.parts['sleeve_' + tag][0, :-1]
            ids = np.unique(np.concatenate([self.parts[k + tag].ravel() for k in ('low_', 'front_', 'back_')]))
            d = np.linalg.norm(self.Q[ids][:, None] - self.Q[ring][None], axis=-1)
            k = d.argmin(1)
            self.lift[ids] = np.maximum(self.lift[ids], (1 - chest[ring][k]) * (1 - step(0, .075, d[np.arange(len(ids)), k])))
        for tag in 'lr':
            ids = self.parts['sleeve_' + tag][1:]
            self.lift[ids] = 1 - chest[ids]

    # ---- the way along the opening's edge and round the neck

    def rim(self, lapel):
        """places and normals from the left front end over the nape to the right one: (points, normals, 0 … 1 up the lapel)"""
        p, ids = self.parts, []
        for tag in 'lr':
            up = []
            if lapel:
                y = self.t['button'] + SOLE
                e = np.r_[p['low_' + tag][:-1, 0], p['front_' + tag][:, 0]]
                up = list(e[self.Q[e, 1] >= y - .010])
            neck = list(p['front_' + tag][-1, :NA + 1])[(1 if lapel else 0):] + list(p['back_' + tag][-1, :NA + 1][::-1][1:])
            ids.append((up, neck))
        (ul, nl), (ur, nr) = ids
        path_ = ul + nl + nr[-2::-1] + ur[::-1]
        P = self.v[path_]
        # (the edge itself may curl: which way the cloth faces is asked of the hand's breadth round it)
        near = np.exp(-.5 * (np.linalg.norm(P[:, None] - self.v[None], axis=-1) / .016) ** 2) * (np.sum(self.n * (self.v - (0, self.cut.stand['chest'][1], -.03)), -1) > 0)
        N = unit(near @ self.n)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        a, b = s[len(ul)] if lapel else 0, s[len(path_) - 1 - len(ur)] if lapel else s[-1]
        return P, N, s, a, b


def cross(rays, p, a, n, d, steps=8):
    """the place `d` m from p the way `a` along the cloth: bit by bit, down onto it each time; where there is none it hangs"""
    q, m = np.array(p, float), np.array(n, float)
    a, h = unit(a - m * np.sum(a * m, -1)[..., None]), (np.asarray(d) / steps)[..., None]
    for _ in range(steps):
        r = q + a * h
        t, k = rays.first((r + m * .022).reshape(-1, 3), -m.reshape(-1, 3))
        ok = ~np.isnan(t) & (np.abs(t - .022) < .018)
        q = np.where(ok[..., None], r + m * (.022 - np.where(ok, t, 0))[..., None], r)
        x, y, z = (rays.v[rays.t[np.maximum(k, 0), i]] for i in range(3))
        f = unit(np.cross(y - x, z - x))
        f = np.where(np.sum(f * m, -1)[..., None] < 0, -f, f)
        m = unit(blur3(np.where(ok[..., None], m * .55 + f * .45, m), 2.0))
        a = a + np.where(ok, 0, -.30)[..., None] * np.array([0, 1.0, 0])
        a = unit(a - m * np.sum(a * m, -1)[..., None])
    return q


def collar(g, rows=121, spec=None, rim=None, rays=None):
    """the strip round the neck: along (rows) × across (15)"""
    how, rise, fall, tip, lap = spec or COLLARS['wcoat' if g.name == 'w:coat' else g.kind]
    P, N, s, a, b = rim or g.rim(how == 'lapel')
    rays = rays or g.rays
    at = np.linspace(0, s[-1], rows)
    get = lambda X: np.stack([np.interp(at, s, X[:, c]) for c in range(3)], -1)
    p, n = blur3(get(P), 2.0), unit(blur3(get(N), 5))
    t = unit(np.gradient(p, axis=0))
    # across: away from the opening, on the cloth
    w = unit(np.cross(t, n))
    neck = g.cut.stand['neck']
    away = p - (neck * (1, 0, 1) + p * (0, 1, 0))
    if np.sum(w * away) < 0:
        w = -w
    k = np.linspace(0, 1, 15)
    up = np.array([0, 1.0, 0])
    # how far along: 0 at the ends … 1 at the nape; and how much of a lapel
    mid = 1 - np.abs(at - (a + b) / 2) / ((b - a) / 2)          # < 0 on the lapels
    lift = unit(up + n * (.18 if how == 'lapel' else 0) - unit(away * (1, 0, 1)) * (np.full(rows, .10) if how == 'lapel' else .40 - (.26 if not spec else 0) * step(.45, .85, mid))[:, None])
    G = np.zeros((rows, 15, 3))
    if how in ('lapel', 'shirt'):
        if how == 'lapel':
            u = np.clip(np.where(at < a, at / max(a, 1e-6), np.where(at > b, (s[-1] - at) / max(s[-1] - b, 1e-6), 1.0)), 0, 1)
            high = rise * step(.05, .55, mid)
            notch = .80
            wide = np.where(u < notch, lap * (u / notch) ** .80, 0)
            coll = tip + (fall - tip) * step(.0, .6, mid)
            wide = np.where((u >= notch) | (mid > 0), coll, wide)
            # (the notch: the lapel's upper edge, then the collar's narrower leaf)
            wide = np.where((u >= notch) & (u < notch + .05) & (mid <= 0), coll * .45, wide)
        else:
            high = rise * (1 - .30 * step(.25, 0, mid))
            # (straight to its points)
            wide = fall + (tip - fall) * np.clip((.40 - mid) / .40, 0, 1) ** 1.7
            if spec:
                # (under a jacket: only its front leaves are seen)
                wide = wide * (1 - .72 * step(.30, .55, mid))
        # the points look down and ahead
        lean = unit(w + t * (np.sign(s[-1] / 2 - at) * (LEAN if how == 'shirt' else 0) * step(.40, 0, np.clip(mid, 0, 1)))[:, None])
        lie = lambda f, o: cross(rays, p, lean, n, wide * f) + n * o
        c = [p - w * .001 - n * .002, p + lift * (.62 * high)[:, None] - w * .002, p + lift * high[:, None] - w * .001 + n * .0015,
             p + lift * (high * .96)[:, None] + w * .0045 + n * .003, None, lie(1.0, .0055), lie(1.0, .0005)]
        mid_ = lie(.55, .0062)
        up_ = p + lift * (high * .52)[:, None] + w * (.006 + .30 * wide)[:, None] + n * .004
        h = step(.004, .022, high)[:, None]
        c[4] = mid_ * (1 - h) + up_ * h
        if spec:
            # (behind, only the stand's edge looks out of the jacket's collar: the leaf there would come through it)
            back_ = step(.30, .52, mid)[:, None]
            for i, k_ in ((3, .97), (4, .62), (5, .25), (6, .0)):
                c[i] = c[i] * (1 - back_) + (p + lift * (high * k_)[:, None] - w * (.0004 if i == 3 else .0012)) * back_
        kn = np.array([0, 2, 4, 6, 9, 12, 14]) / 14
        G = K.curve(kn, np.stack(c, 0).reshape(7, -1))(k).reshape(15, rows, 3).transpose(1, 0, 2)
    elif how in ('band', 'stand'):
        inn = -unit(away * (1, 0, 1))
        high = np.full(rows, rise)
        lean = lift + inn * (.42 if how == 'band' else .05)
        lean = unit(lean)
        thick = .0022 if how == 'band' else .004
        # (sewn on from outside: it reaches down over the opening's edge)
        c = [cross(rays, p, w, n, np.full(rows, .0085 if how == 'stand' else .0055)) + n * .0012, p + n * .0025 + lean * (.25 * high)[:, None], p + n * .0025 + lean * (.6 * high)[:, None], p + n * .002 + lean * (.94 * high)[:, None], p + lean * high[:, None] - n * thick * .3, p + lean * (.9 * high)[:, None] - n * thick, p + lean * (.2 * high)[:, None] - n * thick * 1.3]
        kn = np.array([0, 2, 4, 6, 9, 12, 14]) / 14
        G = K.curve(kn, np.stack(c, 0).reshape(7, -1))(k).reshape(15, rows, 3).transpose(1, 0, 2)
        # (outside first: the same way round as the others)
        G = G[:, ::-1]
    else:
        # a hood that lies on the back: out of the neck's seam, up, over and down again
        m = step(.05, .95, np.clip(mid, 0, 1))
        # (its two ends meet before the throat, low and narrow)
        at_end = step(.0, .16, mid)
        big = fall * (.19 + .18 * m + .63 * step(.35, 1.0, np.clip(mid, 0, 1))) * (.40 + .60 * at_end)
        rise = rise * (.55 + .45 * at_end)
        o = unit(away * (1, 0, 1))
        c = [p - o * .004, p + up * (rise * (.5 + .1 * m))[:, None] - o * .002, p + up * (rise * (.85 + .15 * m))[:, None] + o * np.minimum(.15 * big, .013)[:, None], None, None, None, None]
        # (behind it is a bag that hangs down the back: thick where it is folded over, thinner to its lower edge)
        thick = .024 + .012 * m
        c[3] = cross(rays, p, w, n, .30 * big) + n * (1.10 * thick)[:, None] + up * (rise * (.30 - .16 * m))[:, None]
        c[4] = cross(rays, p, w, n, .72 * big) + n * (.92 * thick)[:, None]
        c[5] = cross(rays, p, w, n, 1.0 * big) + n * (.36 * thick)[:, None]
        c[6] = cross(rays, p, w, n, .80 * big) + n * .001
        c = [x if i < 5 else blur3(x, 2.5) for i, x in enumerate(c)]
        kn = np.array([0, 2, 4, 6, 9, 12, 14]) / 14
        G = K.curve(kn, np.stack(c, 0).reshape(7, -1))(k).reshape(15, rows, 3).transpose(1, 0, 2)
        # (folds: it is cloth, not foam)
        f = np.sin(np.linspace(0, 1, rows) * 34)[:, None] * np.sin(np.pi * k)[None] * .0026 + noise((rows, 15), (9, 3), 4) * .0042
        G = G + L.strip(G)[..., :] * f[..., None] * np.sign(np.sum(L.strip(G) * (G - (neck + (0, .02, 0))), -1))[..., None]
    return G


def blur3(a, s):
    n = int(math.ceil(2.5 * s))
    g = np.exp(-.5 * (np.arange(-n, n + 1) / s) ** 2)
    q = a.reshape(len(a), -1)
    p = np.concatenate([2 * q[:1] - q[n:0:-1], q, 2 * q[-1:] - q[-2:-n - 2:-1]])
    return np.stack([np.convolve(p[:, c], g / g.sum(), 'valid') for c in range(q.shape[1])], -1).reshape(a.shape)


def facing(G, inside):
    """a strip's normals, looking away from `inside`"""
    n = L.strip(G)
    return n if np.sum(n * (G - inside)) >= 0 else -n


# ---------------------------------------------------------------- what is painted on them

def trunk_marks(g, Q, ink, tube):
    sex, kind, t, j = g.sex, 'wcoat' if g.name == 'w:coat' else g.kind, g.t, g.cut.stand
    m = sex == 'm'
    x, y, z = Q[..., 0], Q[..., 1], Q[..., 2]
    n, k = j['neck'], 1 if m else .905
    s = lambda h: h * k + SOLE
    hem = y - (t['hem'] + SOLE * 0 + .026 + t.get('side', .016 if t.get('open') and t['bend'] > 8 else .040) * np.clip(np.abs(x) / .18, 0, 1) ** 2.2)
    front, back = z > -.02, z <= -.02
    F = lambda d, w=None: np.where(front if w is None else front & w, d, 9)
    Bk = lambda d, w=None: np.where(back if w is None else back & w, d, 9)
    if kind in ('suit', 'coat', 'jacket', 'wcoat'):
        button = t['button'] + SOLE
        ink.seam(F(x, y < button), .0024, .5, .0014)
        for r in {'suit': [0, -.100], 'coat': [0, -.120, -.240], 'jacket': [0], 'wcoat': [0, -.115, -.230]}[kind]:
            for bx in ((-.045, .045) if kind == 'wcoat' else (.012,)):
                ink.dot(F(np.hypot(x - bx, y - (button + r - .012))), .0098, .40)
        py = {'suit': s(.900), 'coat': s(.880), 'jacket': s(.905), 'wcoat': s(.880)}[kind]
        for side in (1, -1):
            px, py_ = side * x - .122 * k, y - py - .10 * (side * x - .122 * k)
            ink.plate(within(F(np.maximum(np.abs(px) - .066 * k, np.abs(py_) - .023)), .002), .0030, .40)
        if kind in ('suit', 'coat'):
            ink.plate(within(F(np.maximum(np.abs(x - .098) - .050, np.abs(y - s(1.215) - .12 * (x - .098)) - .011)), .002), .0022, .30)
        ink.seam(F(np.abs(x) - .082 * k, (y < s(1.17)) & (y > py + .03)), .0010, .12)
        ink.seam(Bk(x), .0010, .16)
        ink.seam(Bk(x - .004, hem < (.20 if kind != 'wcoat' else .30)), .0040, .55, .0016)
        for side in (1, -1):
            ink.seam(Bk(side * x - .128 * k + .03 * np.clip(s(1.2) - y, 0, .2)), .0010, .13)
        if kind == 'wcoat':
            # (a belt of its cloth, its buckle a little beside the middle; edges as soft as a texel is wide: they run along the rows)
            belt = within(np.abs(y - s(1.035)) - .021, .0045)
            ink.plate(belt, .0050, .40)
            q = np.maximum(np.abs(x - .006) - .021, np.abs(y - s(1.035)) - .026)
            ink.plate(within(F(np.abs(q + .004) - .004), .002), .0045, .45)
        ink.seam(hem - .004, .0008, .10)
    elif kind in ('shirt', 'oxford', 'blouse'):
        wide = .0165 if m else .012
        ink.h += .0012 * within(F(np.abs(x) - wide), .002)
        ink.seam(F(np.abs(x) - wide), .0008, .16)
        for i in range(8):
            ink.dot(F(np.hypot(x, y - (n[1] - .080 - .085 * k * i))), .0054, .72, .0010)
        ink.seam(Bk(y - s(1.345)), .0010, .18)
        if m:
            ink.plate(within(F(np.maximum(np.abs(x - .092) - .056, np.abs(y - s(1.205)) - .062 + .010 * (1 - np.abs(x - .092) / .056))), .002), .0012, .20)
            ink.seam(Bk(np.abs(x) - .012, y < s(1.345)), .0012, .16)
        ink.seam(hem - .010, .0007, .10)
        if t.get('belt'):
            # (put into the band: what is too much of it stands in folds over the edge, none beside the buttons)
            a = np.arctan2(x, z + .03)
            far = step(.30, .75, np.abs(a)) * (1 - step(.035, .13 + .025 * np.sin(a * 9 + 1), hem))
            fold = np.abs(np.sin(a * 11 + 1.3 * np.sin(a * 3.1 + .7) + 3 * hem * np.sin(a * 5))) ** .7
            ink.h += .0052 * far * fold
            ink.ao *= 1 - .50 * far * (1 - fold) ** 2
    elif kind in ('knit', 'crop', 'cardigan', 'hoodie', 'blouson'):
        rib = t['rib'] - .008
        low = within(hem - rib, .003)
        ink.seam(hem - rib, .0016, .18, .002)
        a = np.arctan2(x, z + .03)
        ink.h += .0010 * np.sin(a * 58) * low
        ink.bright *= 1 - .05 * low
        if kind == 'cardigan':
            edge = np.abs(x) - g.cut.gape(y)
            ink.plate(within(F(np.abs(edge - .015) - .0155), .002), .0022, .40)
            for i in range(5):
                ink.dot(F(np.hypot(edge - .015, y - (n[1] - .20 - .085 * i), x * 0 + np.where(x < 0, 9, 0) * 0)), .0074, .55)
        if kind == 'hoodie':
            q = np.maximum(np.maximum(np.abs(x) - .150 * k, y - s(1.075)), np.abs(x) - .150 * k + .85 * np.clip(y - s(.955), 0, .2))
            ink.plate(within(F(q, hem > rib + .006), .002), .0032, .40)
            for side in (1, -1):
                wave = side * (.034 + .008 * np.sin((n[1] - y) * 22 + side))
                cord = within(F(np.abs(x - wave) - .0036, (y < n[1] - .045) & (y > n[1] - .215)), .0016)
                ink.plate(cord, .0045, .45)
                ink.b = np.maximum(ink.b, cord)
        if kind == 'blouson':
            zip_ = within(F(np.abs(x) - .0052), .0016)
            ink.h -= .0020 * zip_
            ink.ao *= 1 - .35 * line(F(np.abs(x) - .0090), .0008, .003)
            ink.bright += (.60 - ink.bright) * zip_
            for side in (1, -1):
                px, py = side * x - .128, y - s(.985)
                slit = np.maximum(np.abs(px * .92 + py * .38) - .0045, np.abs(py * .92 - px * .38) - .078)
                ink.seam(F(np.maximum(slit, 0)), .0030, .50, .0018)
            ink.b = np.maximum(ink.b, low)
    elif kind == 'tee':
        ink.seam(hem - .020, .0008, .12)
    elif kind == 'parka':
        edge = np.abs(x) - g.cut.gape(y)
        ink.seam(F(edge - .012), .0016, .25)
        ink.seam(np.abs(y - s(1.03)) - .012, .0018, .22, .002)
        for side in (1, -1):
            ink.plate(within(F(np.maximum(np.abs(side * x - .135) - .070, np.abs(y - s(.925)) - .070)), .002), .0034, .42)
        ink.seam(hem - .022, .0008, .10)
    # the seam over the shoulder; the armhole's own
    return ink


def rider_marks(g, Q, ink):
    """a delivery rider's: shoulders in the second colour, a band that throws light back round the chest"""
    k = 1 if g.sex == 'm' else .905
    y, th = Q[..., 1], np.arctan2(Q[..., 0], Q[..., 2] + .03)
    s = lambda h: h * k + SOLE
    ink.b = np.maximum(ink.b * 0, step(s(1.262), s(1.268), y + .012 * np.cos(2 * th)))
    ink.seam(y + .012 * np.cos(2 * th) - s(1.265), .0014, .2)
    ink.c = within(np.abs(y - s(1.170)) - .024, .002)
    ink.seam(np.abs(y - s(1.170)) - .026, .0010, .16)
    return ink


def sleeve_marks(g, size, rider=False):
    w, h = size
    ink, kind, t = Ink((h, w)), 'wcoat' if g.name == 'w:coat' else g.kind, g.t
    ids = g.parts['sleeve_l']
    long = np.linalg.norm(np.diff(g.Q[ids[:, 0]], axis=0), axis=1).sum()
    v = np.clip((np.arange(h) + .5 - L.INSIDE) / (h - 2 * L.INSIDE), 0, 1)[:, None] * np.ones((1, w))
    u = (np.arange(w) + .5)[None] / w
    end = (1 - v) * long
    if kind in ('shirt', 'blouse', 'oxford'):
        ink.plate(within(end - .064, .002), .0014, .26)
    elif kind in ('suit', 'jacket', 'coat', 'wcoat'):
        for i in range(3 if kind != 'coat' else 2):
            ink.dot(np.hypot((u - .80) * .27, end - .032 - .018 * i), .0060, .45)
        ink.seam((u - .78) * .28, .0009, .12)
        if kind == 'wcoat':
            ink.plate(within(np.abs(end - .075) - .014, .002), .0030, .35)
    elif kind in ('knit', 'crop', 'cardigan', 'hoodie', 'blouson'):
        cuff = within(end - .062, .003)
        ink.seam(end - .062, .0020, .24, .002)
        ink.h += .0010 * np.sin(u * 2 * np.pi * 24) * cuff
        if kind == 'blouson' and not rider:
            ink.b = cuff
    elif kind == 'tee':
        ink.seam(end - .018, .0008, .12)
    if rider:
        ink.b = 1 - step(.30, .31, v + .02 * np.cos(u * 2 * np.pi))
        ink.c = within(np.abs(v - .44) * long - .017, .002)
    # under the arm; its head is sewn in
    ink.seam((u - .5) * .36, .0008, .12)
    ink.seam(v * long - .004, .0016, .22, .002)
    return ink.marks()


# ---------------------------------------------------------------- what is worn inside an opening

def bib(g, tie, rows=43, cols=37):
    """the shirt, blouse or vest in a jacket's opening: on the body, from under the button to the neck"""
    t, j = g.t, g.cut.stand
    m, n = g.sex == 'm', j['neck']
    # (a man's shirt: up the throat to under the collar's fold, where the tie's knot sits; without a tie its top button is open)
    # (no higher than the collar's leaves meet: the knot's top stood on the bare throat above them)
    top = n[1] + ((.0175 if tie else -.012) if m and g.kind in ('suit', 'coat') else -.060)
    o = np.array(t['open'])
    # (a coat's opening ends lower than its button is sewn on)
    y0 = (t['button'] + SOLE - (.075 if g.kind == 'coat' else .035)) if t['button'] else t['hem'] + SOLE + .035
    shirt = g.sex == 'm' and g.kind in ('suit', 'coat')
    y = np.linspace(y0, top if shirt else n[1] - .012, rows)
    # (what is worn open swings aside: there the shirt goes on further under it)
    # (but not up to the arms: one that is held forward draws the cloth aside there, and the shirt stood out beside the sleeve)
    half = np.interp(y, o[:, 0] + SOLE, o[:, 1]) + (.030 if t['button'] else .070 - .036 * step(n[1] - .36, n[1] - .26, y))
    half = np.minimum(half, np.interp(y, [n[1] - .10, n[1] - .045, n[1] - .022, n[1] - .008, n[1] + .03], [.2, .092, .046, .0185, .0150] if shirt else [.2, .084, .077, .074, .072]))
    x = np.linspace(-1, 1, cols)[None] * half[:, None]
    Y = np.broadcast_to(y[:, None], x.shape)
    if not shirt:
        # (what is under a woman's jacket has a round neck)
        u = np.linspace(-1, 1, cols)
        Y = y0 + (top + (n[1] - .012 - top) * np.abs(u) ** 2.2 - y0) * np.linspace(0, 1, rows)[:, None]
    elif not tie:
        # (open at the throat, down to its second button)
        u = np.clip(np.abs(x) / .030, 0, 1)
        Y = y0 + (Y - y0) * (1 - (.046 * (1 - u)) / (top - y0))
    P = np.stack([x, Y, 0 * x], -1)
    d = C.Dummy(g.skin)
    hold = g.cut.dummy
    g.cut.dummy = d
    ripple = noise((rows, cols), (7, 5), 3) * .0016
    # (what hangs over the trousers hangs before them)
    over = 0 if t['button'] else .017 * step(n[1] - .33, n[1] - .43, Y)
    P = g.cut._ahead(P, lambda p: .0050 + ripple + over)
    g.cut.dummy = hold
    if shirt:
        P = round_neck(g.sex, P, .0045)
    # (cloth spans the hollow between breast and belly, and between the breasts)
    z = P[..., 2]
    for _ in range(30):
        z[1:-1, 1:-1] = np.maximum(z[1:-1, 1:-1], (z[:-2, 1:-1] + z[2:, 1:-1] + z[1:-1, :-2] + z[1:-1, 2:]) / 4)
    if not t['button']:
        # (what hangs open is drawn over the breast by an arm that is held forward: beside the opening the shirt keeps well behind it)
        z -= .024 * step(.010, .034, np.abs(x) - np.interp(Y, o[:, 0] + SOLE, o[:, 1])) * step(n[1] - .36, n[1] - .27, Y)
    return P


def beneath(g, G, off=.0045):
    """what is worn under the cloth stays under it: drawn back along the way it looks"""
    d = np.array([0, 0, 1.0])
    p = G.reshape(-1, 3)
    t, _ = g.rays.first(p + d * -.030, np.tile(d, (len(p), 1)))
    room = t - .030 - off                       # how far the cloth stands before it
    back = np.where(np.isnan(t), 0, np.minimum(room, 0)).reshape(G.shape[:2])
    for _ in range(3):
        back = np.minimum(back, blur(back, 1.2, 1.2, False))
    return G + d * back[..., None]


def upon(G, base, off):
    """what lies on something is nowhere in it: moved ahead to `off` (m, per column; 0: left as it is) before `base`"""
    p, z = G.reshape(-1, 3), np.array([0, 0, 1.0])
    t, _ = K.Rays(*sheet_mesh(base)).first(p + z * .05, np.tile(-z, (len(p), 1)))
    off = np.tile(np.asarray(off, float), G.shape[0])
    push = np.where(np.isnan(t) | (t > .08) | (off <= 0), 0, np.maximum(.05 - t + off, 0)).reshape(G.shape[:2])
    push = np.max([np.take(push, np.clip(np.arange(G.shape[0]) + i, 0, G.shape[0] - 1), 0) for i in (-1, 0, 1)], 0)
    return G + z * np.maximum(blur(push, 1.2, .6, False), push * .8)[..., None]


def yoke(g, G, rows=73):
    """
    The vest's own neckline round the neck, where `bib` has only its breast: a band on the skin from the opening outwards till it
    is under what is worn over it. (Without it one looked past the neck through an open jacket at the street behind.)
    """
    n = g.cut.stand['neck']
    c = np.array([0, 0, n[2] + .008])
    e = G[-1]                                                       # the bib's upper edge
    way = np.arctan2(np.abs(e[:, 0]), e[:, 2] - c[2])
    k = np.argsort(way)
    f = np.linspace(0, 2 * np.pi, rows)
    q = np.minimum(f, 2 * np.pi - f)
    last, top = way.max(), e[np.argmax(way), 1]
    y = np.interp(q, np.r_[way[k], np.pi], np.r_[e[k, 1], n[1] + .012])
    y = np.where(q > last, top + (n[1] + .012 - top) * step(last, min(last + .9, np.pi), q), y)
    d = np.stack([np.sin(f), 0 * f, np.cos(f)], -1)
    # (from outside onto the body, then along it)
    skin = C.Dummy(g.skin)
    p = c + y[:, None] * (0, 1, 0) + d * .16
    for _ in range(40):
        p = p - d * np.clip(skin.f.at(p) - .001, 0, .02)[:, None]
    round_ = step(last * .75, last * 1.15, q)
    wide, off = (.017 + .024 * round_)[:, None], .0078 - .0045 * round_
    s = np.r_[0, 0, np.linspace(0, 1, 13)]
    out, at = [], p
    for i in range(15):
        if i > 2:
            m = skin.slope(at)
            t = unit(d - m * np.sum(d * m, -1)[:, None] - np.array([0, .8, 0]) + m * m[:, 1:2] * .8)
            at = skin.on(at + t * wide * (s[i] - s[i - 1]), .001)
        m = unit(skin.slope(at) + d * .3)
        h = -.004 if i == 0 else off * .6 + .0010 if i == 1 else off * (1 - .22 * s[i] - .45 * round_ * s[i])
        q_ = at + m * np.broadcast_to(h, (rows,))[:, None] - np.array([0, .006 if i == 0 else 0, 0])
        # (never out through what is worn over it)
        over, _ = g.rays.first(q_ - m * .03, m)
        out.append(q_ + m * np.where(np.isnan(over), 0, np.clip(over - .03 - .0045, -.02, 0))[:, None])
    return np.stack(out, 1)


def bib_marks(g, G, size, tie):
    r, c = np.linspace(0, G.shape[0] - 1, size[1]), np.linspace(0, G.shape[1] - 1, size[0])
    Q, ink = L.between(G, r, c), Ink((size[1], size[0]))
    x, y, q = Q[..., 0], Q[..., 1], np.abs(Q[..., 0])
    n = g.cut.stand['neck']
    ink.b += 1
    shirt = g.sex == 'm' and g.kind in ('suit', 'coat')
    if shirt or g.kind == 'jacket':
        ink.seam(np.abs(x) - .0165, .0009, .14)
        # (a tie hangs before them)
        for i in range(0 if tie else 6):
            ink.dot(np.hypot(x, y - (n[1] - .055 - .085 * i)), .0052, .74, .0010)
    if not shirt:
        ink.seam((1 - np.linspace(0, 1, size[1]))[:, None] * .40 * np.ones((1, size[0])) - .012, .0010, .20)
    if tie:
        ky = n[1] + .016
        # (at the opening's lowest point there is nothing but it)
        foot = G[..., 1].min()
        wt = .05 * step(foot + (.120 if g.kind == 'coat' else .085), foot + (.085 if g.kind == 'coat' else .050), y) + np.where(y > ky - .036, .0175 - .11 * np.clip(ky - y, 0, .04), .0135 + .060 * np.clip(ky - .036 - y, 0, .4))
        b = within(np.where(y < ky + .014, q - wt, 9), .0018)
        ink.plate(b, .0050, .50)
        ink.c = b
        ink.b = np.maximum(ink.b - b, 0)
        ink.seam(np.where(b > .5, y - (ky - .036), 9), .003, .45)
    return ink.marks()


def shirt_neck(g, tie):
    """the shirt's own neckline under a jacket, on the body: what `rim` gives for the collar (without a tie its top button is open)"""
    line_ = C.from_middle(g.cut.neckline()[:4], 24)
    back = C.from_middle(g.cut.neckline()[3:][::-1], 24)[::-1]
    h = np.vstack([line_, back[1:]])
    j = g.cut.stand['neck']
    # (as if the arms hung: the neck does not move)
    c = np.array([0, 0, j[2] + .008])
    r = np.hypot(h[:, 0], h[:, 2] - c[2])
    import people_head as H
    # (round the neck that is drawn, 4 mm off it)
    k = np.linspace(0, 1, len(h))
    y = j[1] + np.interp(k, [0, .25, .5, .75, 1], [-.018 if tie else -.030, -.004 if tie else -.008, .020, .018, .012])
    d = np.stack([h[:, 0], 0 * r, h[:, 2] - c[2]], -1) / np.maximum(r, 1e-6)[:, None]
    t, _ = K.Rays(*H.skull(g.sex)).first(c + y[:, None] * (0, 1, 0), d)
    t = np.minimum(np.where(np.isnan(t), .07, t), .072 if g.sex == 'm' else .064) + .0045
    t = np.convolve(np.r_[[t[0]] * 6, t, [t[-1]] * 6], np.ones(13) / 13, 'valid')
    h = c + d * t[:, None] + y[:, None] * (0, 1, 0)
    h[[0, -1], 0] = 0
    if not tie:
        # (the two fronts stand apart, the more the higher)
        h[:, 0] += .0110 * step(.22, .0, k)
    P = np.vstack([h, h[-2::-1] * (-1, 1, 1)])
    N = unit((P - np.array([0, 0, c[2]])) * (1, 0, 1) + np.array([0, .035, 0]))
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    return P, N, s, 0, s[-1]


def round_neck(sex, G, off=.0030, nape=None, snug=0.0):
    """a strip stands round the neck of the head that is drawn, `off` m from it (behind: `nape`), not in it; `snug`: how much of a wider way round is taken in"""
    import people_head as H
    rays = K.Rays(*H.skull(sex))
    p = G.reshape(-1, 3)
    n, h = (B.JOINTS[sex][k] for k in ('neck', 'head'))
    f = np.clip((p[:, 1] - n[1]) / (h[1] - n[1]), 0, 1)[:, None]
    c = (n * (1 - f) + h * f) * (1, 0, 1) + p * (0, 1, 0)
    d = (p - c)
    r = np.linalg.norm(d, axis=1)
    d = d / np.maximum(r, 1e-6)[:, None]
    t, _ = rays.first(c, d)
    # (its leaves one over the other still: the inner side nearest, the outer one a few mm further; and in one sweep, not point by point)
    over = np.interp(np.linspace(0, 1, G.shape[1]), np.array([0, 4, 6, 9, 12, 14]) / 14, [0, .0005, .003, .0045, .005, .003])
    low = step(n[1] - .045, n[1] - .015, p[:, 1])
    if nape is not None:
        behind = step(.30, .62, 1 - np.abs(np.linspace(-1, 1, G.shape[0])))
        off = np.repeat(off + (nape - off) * behind, G.shape[1])
    far = np.where(np.isnan(t) | (t > .085), 0, t + off + np.tile(over, G.shape[0]))
    push = (np.maximum(far - r, 0) * low).reshape(G.shape[:2])
    push = np.max([np.take(push, np.clip(np.arange(G.shape[0]) + i, 0, G.shape[0] - 1), 0) for i in (-1, 0, 1)], 0)
    push = np.maximum(blur3(push, 2.5), 0)
    if snug:
        # (its foot stays where it is sewn on; what stands leans to the neck, and the leaf that is folded over it goes with that)
        room = np.where(np.isnan(t) | (t > .085), 0, r - t - off).reshape(G.shape[:2])[:, 3:6].min(1)
        lean = np.interp(np.arange(G.shape[1]), [0, 1, 3, 8, 14], [0, .4, 1, 1, .55])
        # (its outer leaf lies on what it is buttoned over, not in it)
        push[:, 7:] += .0030
        push = push - blur3(np.clip(room, 0, .03)[:, None], 3) * lean[None] * snug
    return G + d.reshape(G.shape) * push[..., None]


def forearm(sex, start, rows=41, cols=41):
    """the bare arm under a short sleeve, from inside it to the wrist (left)"""
    j = B.JOINTS[sex]
    ax = K.curve([0, 1, 2, 3], [j['shoulder'], j['elbow'], j['wrist'], j['hand']])
    s = np.linspace(start, 2.06, rows)
    c = ax(s)
    T = unit(ax(s + .02) - ax(s - .02))
    Z = unit(np.array([0, 0, 1.0]) - T * T[:, 2:])
    X = np.cross(T, Z)
    a = np.linspace(0, 2 * np.pi, cols) + np.pi
    D = np.sin(a)[None, :, None] * X[:, None] + np.cos(a)[None, :, None] * Z[:, None]
    f = B.arms(sex, h=.004)
    r = np.linspace(.008, .075, 80)
    d = f.at(c[:, None, None] + D[:, :, None] * r[None, None, :, None])
    k = np.maximum(np.argmax(d > 0, -1), 1)
    p, q = np.take_along_axis(d, k[..., None] - 1, -1)[..., 0], np.take_along_axis(d, k[..., None], -1)[..., 0]
    R = r[k - 1] + (r[k] - r[k - 1]) * np.clip(-p / np.maximum(q - p, 1e-6), 0, 1)
    return c[:, None] + D * R[..., None]


# ---------------------------------------------------------------- a whole top

#: name in the game → (cloth it is cut from, tie)
TOPS = {
    'm:suit': ('suit', True), 'm:open': ('suit', False), 'm:coat': ('coat', True), 'm:shirt': ('shirt', False), 'm:oxford': ('oxford', False), 'm:knit': ('knit', False), 'm:tee': ('tee', False), 'm:hoodie': ('hoodie', False), 'm:blouson': ('blouson', False), 'm:parka': ('parka', False), 'm:rider': ('blouson', False),
    'w:blouse': ('blouse', False), 'w:knit': ('knit', False), 'w:crop': ('crop', False), 'w:tee': ('tee', False), 'w:jacket': ('jacket', False), 'w:cardigan': ('cardigan', False), 'w:coat': ('coat', False), 'w:hoodie': ('hoodie', False),
}
_settled = {}


def settled(name, folder):
    if name not in _settled:
        _settled[name] = Settled(name, folder)
    return _settled[name]


def top(name, folder):
    sex, kind = name.split(':')
    cloth, tie = TOPS[name]
    g = settled(f'{sex}:{cloth}', folder)
    t, inside = g.t, np.array([0, g.cut.stand['chest'][1], -.03])
    strips = {}
    has = COLLARS.get('wcoat' if g.name == 'w:coat' else cloth)
    if has:
        strips['collar'] = collar(g)
    if cloth in ('shirt', 'oxford', 'blouse'):
        strips['collar'] = round_neck(sex, strips['collar'], .0075, .0060, snug=.7)
    if t.get('open'):
        strips['bib'] = bib(g, tie)
        strips['bib'] = beneath(g, strips['bib'])
        if sex == 'm' and cloth in ('suit', 'coat'):
            G = strips['bib']
            # (its leaves lie on a shirt that is closed: over an open one's edge they would fall into it)
            G = collar(g, 73, ('shirt', .034, .026, .060, 0), shirt_neck(g, tie), K.Rays(*sheet_mesh(G if tie else beneath(g, bib(g, True)))))
            # (round the neck, not in it)
            G = round_neck(sex, G + blur3(C.Dummy(g.skin).out(G, .0032 if tie else .0062) - G, 1.5), .0050, .0020, snug=1)
            strips['under'] = upon(G, strips['bib'], [0] * 5 + [.0015, .0025, .0035, .0042, .0046, .0046, .0044, .0040, .0034, .0026])
            # (and the jacket's collar round that)
            strips['collar'] = round_neck(sex, strips['collar'], -.03, .0085)
        else:
            strips['under'] = yoke(g, strips['bib'])
    if t['end'] < 1.5:
        strips['arm'] = forearm(sex, max(t['end'] - .22, .1))
    g.extra = [sheet_mesh(G) for G in strips.values()]
    g.lit()
    g.lifted()
    tubes = {}
    trunk, arm = panel_weights(sex, loose(sex, g.v[np.unique(g.grid('low'))]) if cloth == 'coat' else 1.0 if sex == 'w' else .56), arm_weights(sex)
    hem = .003 if t['mass'] < .3 else .005
    for tube in ('low', 'front_l', 'front_r', 'back', 'sleeve'):
        ids = g.grid(tube)
        size = SIZES[tube]
        s = L.Sheet(tube, g.v[ids], g.n[ids], g.Q[ids], g.ao[ids], size, A=g.lift[ids], raw={'low': 'z', 'sleeve': 'a'}.get(tube, 'azlr'), rows=ROWS[tube], cols=COLUMNS[tube], closed=tube == 'sleeve', hems=(hem, None) if tube == 'low' else (None, hem) if tube == 'sleeve' else (None, None), marks={}, weigh=(arm_weights(sex, True) if t['end'] < 1.5 else arm) if tube == 'sleeve' else trunk)
        if tube == 'sleeve':
            s.marks = sleeve_marks(g, size, kind == 'rider')
        else:
            r, c = s.texels()
            ink = Ink((size[1], size[0]))
            Q = L.between(s.Q, r, c)
            trunk_marks(g, Q, ink, tube)
            if kind == 'rider':
                rider_marks(g, Q, ink)
            s.marks = ink.marks()
        s.bake()
        tubes[tube] = s
    everything = [(g.v, g.q), g.skin_mesh, *g.extra]
    for tube, G in strips.items():
        middle = {'arm': None, 'collar': g.cut.stand['neck'] - (0, .02, 0), 'under': g.cut.stand['neck'] - (0, .02, 0)}.get(tube, inside)
        if tube == 'arm':
            N = facing(G, G[:, :-1].mean(1, keepdims=True))
        else:
            N = facing(G, middle)
        ao = L.shade(G, N, everything)
        size = SIZES[tube]
        ink = Ink((size[1], size[0]))
        marks = ink.marks()
        if tube == 'bib':
            marks = bib_marks(g, G, size, tie)
        elif tube == 'under':
            ink.b += 1
            ink.seam((np.arange(size[0]) / size[0] - .80)[None] * .10 * np.ones((size[1], 1)), .0006, .12)
        elif tube == 'arm':
            ink.b += 1
            ink.c += 1
        elif cloth in ('knit', 'crop', 'tee', 'blouson'):
            v = np.arange(size[1])[:, None] / size[1]
            ink.h += .0008 * np.sin(v * 2 * np.pi * (64 if cloth != 'tee' else 90)) * np.ones(size[0]) * (0 if cloth == 'tee' else 1)
            u = np.arange(size[0])[None] / size[0]
            ink.seam((u - .90) * .05 * np.ones((size[1], 1)), .0010, .20, .0016)
            if cloth == 'blouson' and kind != 'rider':
                ink.b += 1
        elif has and has[0] in ('lapel', 'shirt'):
            u = np.arange(size[0])[None] / size[0]
            ink.seam((u - .82) * .10 * np.ones((size[1], 1)), .0005, .10)
        weigh = arm if tube == 'arm' else trunk
        tubes[tube] = L.Sheet(tube, G, N, G, ao, size, rows=ROWS[tube], cols=COLUMNS[tube], closed=tube == 'arm', marks=marks, weigh=weigh, smooth=.15)
    return dict(slot='top', name=name, tubes=tubes)


def panel_weights(sex, swing):
    """the trunk's cloth; `lift`: how much of it goes with the arm (as the sleeve's own edge does)"""
    trunk = body_weights(sex, swing)

    def f(p, lift=None):
        cls, b, w = trunk(p)
        near = cls != CLASS['body']
        if near.any():
            # (what `body_weights` gives to the arm by its place: here the chest's)
            c2, b2, w2 = shares(CLASS['body'], (BONE['chest'], np.ones(near.sum())))
            cls[near], b[near], w[near] = c2, b2, w2
        if lift is not None:
            k = lift.ravel() > .004
            if k.any():
                e = lift.ravel()[k]
                c2, b2, w2 = shares(CLASS['arm'], (31, 1 - e), (0, e))
                cls[k], b[k], w[k] = np.where(p[k, 0] > 0, CLASS['arm'], CLASS['arm'] + 1), b2, w2
        return cls, b, w
    return f


def sheet_mesh(G):
    r, c = G.shape[:2]
    i, k = np.meshgrid(np.arange(r - 1), np.arange(c - 1), indexing='ij')
    a = (i * c + k).ravel()
    return G.reshape(-1, 3), np.stack([a, a + 1, a + c + 1, a + c], -1)

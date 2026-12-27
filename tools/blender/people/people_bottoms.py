"""
Trousers, bare legs and skirts as the game draws them (people_legs.py settled them): their tubes and what is sewn and
painted on them.
"""
import numpy as np

import people_body as B
import people_cut as C
import people_kit as K
import people_lay as L
import people_legs as G
from people_cut import DROP, INNER, LEG, OUTER, SEAT, SUB, WAIST
from people_ink import Ink, body_weights, leg_weights, line, loose, noise, within

SOLE = B.SOLE
step = K.step
NO, NI, NS, NL, NW, ND = (n * SUB for n in (OUTER, INNER, SEAT, LEG, WAIST, DROP))

_O = [list(range(0, NO + 1, 3)), [0, 9, 18, 27, 39, 48, 57, 66], [0, 21, 45, 66], [0, 33, 66]]
_I = [list(range(NO, NO + NI + 1, 3)), [NO, NO + 9, NO + NI], [NO, NO + NI], [NO, NO + NI]]
COLUMNS = {
    'seat': [o + [2 * NO - k for k in o[-2::-1]] for o in _O],
    'leg': [o + i[1:] for o, i in zip(_O, _I)],
    'skirt': [list(range(0, NW + 1, 3)), list(range(0, NW + 1, 6)), list(range(0, NW + 1, 12)), list(range(0, NW + 1, 24))],
}
ROWS = {
    'seat': [list(range(0, NS + 1, 3)), [0, 9, 18, 27], [0, 27], [0, 27]],
    'leg': [list(range(0, NL + 1, 3)), [0, 9, 18, 27, 36, 45, 51, 57, 66, 78, 87, 96], [0, 21, 48, 72, 96], [0, 48, 96]],
    'skirt': [list(range(0, ND + 1, 3)), list(range(0, ND + 1, 9)), [0, 24, 48, 72], [0, 36, 72]],
}
SIZES = {'seat': (384, 96), 'leg': (200, 384), 'skirt': (448, 240)}


#: how much of the even room between leg and cloth is left (as `people_tops.SLIM`)
SLIM = {'slacks': .52, 'jeans': .55, 'wide': .82, 'tapered': .55, 'slim': .80, 'straight': .70, 'flow': .90}


#: m a very wide leg is shorter by than it was cut
SHORTER = {'flow': .030, 'wide': .010}


#: what is left of a wide leg's breadth at its hem: cut as the pattern has it and carried by the shin it swung about as a horn
TAPER = {'flow': .76, 'wide': .83}
#: the same for a skirt that falls in folds: it stood round the knees as a lampshade
FALLS = {'flare': .85, 'pleats': .87}


def slim(v, leg, sex, kind):
    """a leg's cloth taken in evenly towards the leg, its folds left as deep as they fell: it stood off all round, and everybody walked in sacks"""
    from people_fit import blur
    j = B.JOINTS[sex]
    G = leg[:, :-1]
    p = v[G]
    best, at = np.full(p.shape[:2], 9.0), np.zeros_like(p)
    for a, b in ((j['hip'], j['knee']), (j['knee'], j['ankle'])):
        t = np.clip(np.sum((p - a) * (b - a), -1) / np.sum((b - a) ** 2), 0, 1)
        o = a + (b - a) * t[..., None]
        d = np.linalg.norm(p - o, axis=-1)
        at, best = np.where((d < best)[..., None], o, at), np.minimum(best, d)
    off = np.maximum(C.kept(f'legs-{sex}', lambda: B.body(sex, .006, arms=False)).at(p), 0)
    even = blur(off, 4, 7)
    y = p[..., 1]
    # (from under the crotch down; over the shoe it keeps the room it has)
    w = step(j['hip'][1] - .08, j['hip'][1] - (.30 if sex == 'm' else .42), y) * (.45 + .55 * step(.10, .26, y))
    in_ = np.minimum(even * (1 - SLIM.get(kind, .7)) * w, np.maximum(off - .006, 0))
    v = v.copy()
    v[G] = at + (p - at) * ((best - in_) / np.maximum(best, 1e-6))[..., None]
    if kind in TAPER:
        k = 1 - (1 - TAPER[kind]) * step(j['hip'][1] - .12, j['knee'][1] - .12, y)
        v[G] = at + (v[G] - at) * np.stack([k, 1 + 0 * k, k], -1)
    if kind in SHORTER:
        # (so wide a leg lay on the ground all round: the shoe looks out before it)
        low = v[leg, 1].min()
        up = SHORTER[kind] * np.clip((j['knee'][1] - v[:, 1]) / (j['knee'][1] - low), 0, 1)
        v[:, 1] += up
    return v


#: how much of the even room round the hips is left
HIPS = {'slacks': .42, 'jeans': .45, 'tapered': .42, 'wide': .60, 'straight': .75, 'flow': .80, 'slim': .85}


def hips(v, sex, kind):
    """the same round the hips, before and beside them: trousers sit on the hip bones, and only below them does the cloth hang free"""
    from scipy.sparse import coo_matrix
    from scipy.spatial import cKDTree
    j = B.JOINTS[sex]
    ids = np.flatnonzero(v[:, 1] > j['hip'][1] - .30)
    p = v[ids]
    off = C.kept(f'legs-{sex}', lambda: B.body(sex, .006, arms=False)).at(p)
    wide = .03
    near = cKDTree(p).sparse_distance_matrix(cKDTree(p), 2.2 * wide, output_type='coo_matrix')
    near = coo_matrix((np.exp(-.5 * (near.data / wide) ** 2), (near.row, near.col)), shape=near.shape).tocsr()
    even = near.multiply(1 / np.asarray(near.sum(1))).tocsr() @ np.maximum(off, 0)
    c = np.array([0, 0, j['hip'][2]])
    r = np.hypot(p[:, 0], p[:, 2] - c[2])
    # (all of it from the crotch to under the belt; the inside of the thighs is not touched)
    w = step(j['hip'][1] - .28, j['hip'][1] - .06, p[:, 1]) * step(j['spine'][1] + .02, j['spine'][1] - .06, p[:, 1]) * step(.05, .105, r)
    in_ = np.minimum(even * (1 - HIPS.get(kind, .7)) * w, np.maximum(off - .005, 0))
    v = v.copy()
    k = (r - in_) / np.maximum(r, 1e-6)
    v[ids, 0], v[ids, 2] = p[:, 0] * k, c[2] + (p[:, 2] - c[2]) * k
    return v


def bottom(name, folder):
    sex, kind = name.split(':')
    j, bare = B.JOINTS[sex], kind == 'bare'
    d = np.load(f'{folder}/{name.replace(":", "-")}.npz')
    v, q, Q = d['v'], d['q'], d['cut']
    seat, leg = d['part_seat'], d['part_leg']
    if not bare:
        v = hips(slim(v, leg, sex, kind), sex, kind)
    # (the whole pair: the settled half and its mirror image)
    w = np.vstack([v, v * (-1, 1, 1)])
    n = L.normals(w, np.vstack([q, q[:, ::-1] + len(v)]))[:len(v)]
    mid = np.abs(v[:, 0]) < 1e-9
    n[mid, 0] = 0
    n = n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]
    if not bare:
        # (clear of any shoe: they are all laid on one)
        v = v + n * (.0045 * step(.175, .115, v[:, 1]))[:, None]
        w = np.vstack([v, v * (-1, 1, 1)])
    else:
        # (under a skirt nobody sees the thighs: thinner they stay under it at every step)
        v = v - n * (.014 * step(.54, .66, v[:, 1]))[:, None]
        w = np.vstack([v, v * (-1, 1, 1)])
    f = K.Field((-.22, -.02, -.24), (.22, j['spine'][1] + .1, .24), .005)
    if not bare:
        f = C.kept(f'legs-{sex}', lambda: B.body(sex, .006, arms=False))
        solids = [f.mesh()]
    else:
        solids = []
    ao = L.shade(v, n, [(w, np.vstack([q, q[:, ::-1] + len(v)])), *solids], reach=.075)
    if not bare:
        # (further down the other leg is only beside it while one stands; where two wide ones touch, its dark would stay as blots)
        own, k = L.shade(v, n, [(v, q), *solids], reach=.075), step(j['hip'][1] - .13, j['hip'][1] - .03, v[:, 1])
        ao = ao * k + own * (1 - k)
        # (nor is the fork the black hole it is in a pair of legs held shut: at every step light comes in)
        ao = np.maximum(ao, .42 + .16 * step(.0, .06, np.abs(v[:, 0])))
    flip = np.array([-1, 1, 1])
    full = lambda a, m=1: np.concatenate([a[seat], (a[seat] * m)[:, -2::-1]], 1)
    tubes = {}
    waist = Q[seat][-1, 0, 1]
    weigh = leg_weights(sex, .45 if not bare else 1.0)
    if not bare:
        s = L.Sheet('seat', full(v, flip), full(n, flip), full(Q, flip), np.concatenate([ao[seat], ao[seat][:, -2::-1]], 1), SIZES['seat'], rows=ROWS['seat'], cols=COLUMNS['seat'], raw='alr', weigh=weigh)
        r, c = s.texels()
        P = L.between(s.Q, r, c)
        s.marks = seat_marks(P, kind, waist)
        s.bake()
        tubes['seat'] = s
    s = L.Sheet('leg', v[leg], n[leg], Q[leg], ao[leg], SIZES['leg'], rows=ROWS['leg'], cols=COLUMNS['leg'], raw='a', closed=True, hems=(None, .005), weigh=weigh)
    r, c = s.texels()
    s.marks = leg_marks(L.between(s.P, r, c), c / (NO + NI), sex, kind)
    s.bake()
    tubes['leg'] = s
    return dict(slot='bottom', name=name, tubes=tubes)


def seat_marks(P, kind, top_):
    ink = Ink(P.shape[:2])
    x, y = P[..., 0], P[..., 1]
    front, back = P[..., 2] > -.012, P[..., 2] <= -.012
    F, Bk = (lambda d, w=True: np.where(front & w, d, 9)), (lambda d, w=True: np.where(back & w, d, 9))
    belt = within(top_ - .036 - y, .002)
    ink.plate(belt, .0022, .35)
    ink.b = belt
    ink.dot(F(np.maximum(np.abs(x) - .018, np.abs(y - top_ + .018) - .014) + .001), .0, 1.9, .002)
    under = y < top_ - .036
    ink.seam(F(x - .004 - .024 * step(.10, .16, top_ - y) * 0, under), .0014, .22)
    ink.seam(F(x - .028 + .024 * step(.10, .16, top_ - y), under & (y > top_ - .17)), .0008, .14)
    ink.seam(Bk(x, under), .0014, .22)
    for side in (1, -1):
        ink.seam(F(side * x - .150 + .22 * (top_ - .036 - y), under & (y > top_ - .19)), .0018, .34)
        if kind == 'jeans':
            box = np.maximum(np.abs(side * x - .078) - .062, np.abs(y - (top_ - .150)) - .066 + .012 * (1 - np.abs(side * x - .078) / .062))
            ink.plate(within(Bk(box), .002), .0016, .32)
            ink.seam(Bk(y - (top_ - .072) - .20 * np.abs(x) + .012, under), .0010, .16)
        elif kind != 'flow':
            ink.seam(Bk(y - (top_ - .105), np.abs(side * x - .080) < .058), .0020, .38)
    if kind == 'jeans':
        th = np.arctan2(x, P[..., 2] + .01)
        ink.bright *= 1 + .10 * np.exp(-((th - .55) / .35) ** 2) + .10 * np.exp(-((th + .55) / .35) ** 2)
    return ink.marks()


def leg_marks(P, u, sex, kind):
    """u: 0 the front's middle seam, round the outside to the back's, then the inside of the leg"""
    j = B.JOINTS[sex]
    ink, y = Ink(P.shape[:2]), P[..., 1]
    u = u[None] * np.ones_like(y)
    if kind == 'bare':
        # socks to under the knee; their edge
        high = j['knee'][1] - .075
        ink.b = within(y - high, .002)
        ink.seam(y - high, .0010, .12)
        return ink.marks()
    # (bearings as people_legs lays the columns: the inside of the leg at −90°)
    th = (u * 2 * np.pi - np.pi / 2 - np.pi * NI / (NO + NI) * -1 + np.pi) % (2 * np.pi) - np.pi
    th = (-np.pi / 2 + 2 * np.pi * (u + NI / 2 / (NO + NI)) + np.pi) % (2 * np.pi) - np.pi
    rows = np.arange(P.shape[0])
    end = np.cumsum(np.r_[np.linalg.norm(np.diff(P.mean(1)[::-1], axis=0), axis=1), 0])[::-1][:, None] * 0 + (P.shape[0] - 1 - rows)[:, None] * (np.linalg.norm(np.diff(P, axis=0), axis=-1).mean())
    ink.seam(end - .030, .0008, .10)
    long = .13 if sex == 'm' else .115
    girth = .070
    if kind in ('slacks', 'wide', 'flow', 'straight'):
        crease = np.exp(-(np.angle(np.exp(1j * (th - .03))) / .09) ** 2) + np.exp(-(np.angle(np.exp(1j * (th - np.pi + .03))) / .09) ** 2)
        ink.h += (.0026 if kind != 'flow' else .0016) * crease * step(j['hip'][1] - .02, j['hip'][1] - .16, y)
    for at in (np.pi / 2, -np.pi / 2):
        ink.seam(np.angle(np.exp(1j * (th - at))) * girth, .0012 if kind != 'jeans' else .0022, .16 if kind != 'jeans' else .28)
    if kind == 'jeans':
        k_ = np.exp(-(th / .75) ** 2)
        ink.bright *= 1 + .30 * k_ * np.exp(-((y - j['knee'][1] - .13) / .20) ** 2) + .12 * k_ + .10 * noise(y.shape, (24, 10), 5)
        ink.bright *= 1 + .12 * line(np.angle(np.exp(1j * (th - np.pi / 2))) * girth, .001, .006) + .14 * line(end - .008, .003, .006)
    return ink.marks()


#: tops that hang over a skirt or trousers (a blouse is tucked in, a coat is wide enough)
def skirt(name, folder):
    sex, kind = name.split(':')
    j, t = B.JOINTS[sex], G.SKIRTS[name]
    d = np.load(f'{folder}/{name.replace(":", "-")}.npz')
    v, q, Q, ids = d['v'], d['q'], d['cut'], d['part_skirt']
    if kind == 'long':
        from people_walk import narrower
        k, c = narrower(v[:, 1]), np.array([0, 0, v[ids[:, :-1]].mean((0, 1))[2]])
        v = c + (v - c) * np.stack([k, 1 + 0 * k, k], -1)
    if kind in FALLS:
        k, c = 1 - (1 - FALLS[kind]) * step(j['hip'][1] + .04, t['low'] + .10, v[:, 1]), np.array([0, 0, v[ids[:, :-1]].mean((0, 1))[2]])
        v = c + (v - c) * np.stack([k, 1 + 0 * k, k], -1)
    n = L.normals(v, q)
    ao = L.shade(v, n, [(v, q), C.kept(f'legs-{sex}', lambda: B.body(sex, .006, arms=False)).mesh()], reach=.09)
    s = L.Sheet('skirt', v[ids], n[ids], Q[ids], ao[ids], SIZES['skirt'], rows=ROWS['skirt'], cols=COLUMNS['skirt'], closed=True, hems=(.005, None), weigh=body_weights(sex, loose(sex, v, kind == 'long'), kind == 'long'))
    r, c = s.texels()
    P = L.between(s.Q, r, c)
    ink, y = Ink(P.shape[:2]), P[..., 1]
    girdle_ = Q[:, 1].max()
    band = within(girdle_ - .032 - y, .002)
    ink.plate(band, .0018, .30)
    if kind in ('flare', 'long'):
        # (what the solver's net is too coarse for: the falls between the big folds, from under the hip down, deeper to the hem)
        th = np.arctan2(P[..., 0], P[..., 2] + .01)
        run = th * 9 + 1.7 * np.sin(th * 2 + .8) + 1.1 * np.sin(th * 5 + 2.1) + .5 * np.sin(y * 7 + th * 3)
        fall = np.sin(run) ** 2 / (np.sin(run) ** 2 + .30) * 1.3
        down = step(girdle_ - .10, t['low'] + .10, y)
        ink.h += (.0070 if kind == 'long' else .0055) * down * fall
        ink.ao *= 1 - .42 * down * (1 - fall) ** 2
    ink.seam(y - (t['low'] + .024), .0007, .10)
    if kind == 'tight':
        ink.seam(np.where(P[..., 2] < 0, P[..., 0], 9), .0012, .18)
        ink.seam(np.where((P[..., 2] < 0) & (y < t['low'] + .17), P[..., 0] - .004, 9), .0040, .55, .0016)
    s.marks = ink.marks()
    s.bake()
    return dict(slot='skirt', name=name, tubes={'skirt': s})

"""
ba.py <id> [--start guess|last|solved]: the cameras of a subject's photographs, and where its clicked points lie, out of
clicks.py (native pixels). README §4 explains clicks.py; the example is cars/fitdata/supra/clicks.py.

Solved together: every photo's camera (7 numbers, k1 for the photos in K1), the points (one place for left and right:
the subject is taken as symmetric), how each photographed vehicle stands on its springs (all photos of one vehicle share
it), the hubs' distance from the middle, the plates. Robust least squares, priors from clicks.py.

--start guess    a fan of directions for every camera (the default when the working folder has no solution yet)
        last     the working folder's solution (the default when there is one: after a change of a few clicks)
        solved   the solution in git
Writes solved/cams.json and solved/pts.json into the working folder. The Supra (8 photos, 151 clicks) takes 3–4 minutes
from a guess: `tools/gate/run.sh cpu python ba.py supra`.
"""
import argparse
import math

from subject import Subject                                                          # first: it says how many threads numpy takes
import numpy as np
from scipy.optimize import least_squares

from camera import pinhole

HUBS = {'HF': 0, 'HR': 1}                                                            # front and rear hub: their names in clicks.py


def plate_corners(at, size, q):
    """corners (the subject's left upper, right upper, right lower, left lower) of a flat rectangle across the middle line, moved by q"""
    c = np.array([q[0] * 0.006, at[0] + q[1] * 0.08, at[1] + q[2] * 0.08])
    a, yaw, roll = at[2] + q[3] * 0.12, q[4] * 0.012, q[5] * 0.012
    U, V = np.array([1, 0, 0.0]), np.array([0, math.cos(a), math.sin(a)])
    U = U * math.cos(yaw) + np.cross(U, V) * math.sin(yaw)
    U, V = U * math.cos(roll) + V * math.sin(roll), V * math.cos(roll) - U * math.sin(roll)
    w, h = size[0] / 2, size[1] / 2
    return np.stack([c + U * w + V * h, c - U * w + V * h, c - U * w - V * h, c + U * w - V * h])


class Clicks:
    """clicks.py read once for all: points, photographs, priors"""

    def __init__(self, s):
        m = s.clicks
        self.photos, self.size, self.f0 = list(m.OBS), m.SIZE, m.F0
        self.vehicle = getattr(m, 'CAR', None) or {p: 'one' for p in self.photos}
        self.ref = getattr(m, 'REF', self.vehicle[self.photos[0]])
        self.k1, self.wheels = getattr(m, 'K1', set()), getattr(m, 'WHEEL', set(HUBS))
        self.obs = {p: {n: (*o, 1.0)[:3] for n, o in m.OBS[p].items()} for p in self.photos}
        self.guess = m.P
        self.names = sorted({n[:-2] for p in self.photos for n in self.obs[p]})
        self.plate, self.plate_at = getattr(m, 'PLATE', {}), getattr(m, 'PLATEAT', {})
        self.plates = sorted({v[0] for v in self.plate.values()})
        self.plate_size = lambda k: getattr(m, 'PLATESIZES', {}).get(k, getattr(m, 'PLATESIZE', (0.330, 0.165)))
        self.ride_y, self.middle = s.option('RIDE_Y', 0.31), np.array(s.middle, float)
        missing = [n for n in self.names if n not in m.P]
        if missing:
            raise SystemExit(f'clicks.py: no guess in P for {missing}')


def first_camera(c, p, distances):
    """a camera from the points' guesses alone: the best of a fan of directions, then refined"""
    names = list(c.obs[p])
    X = np.array([np.array(c.guess[n[:-2]][0]) * [-1 if n.endswith('_R') else 1, 1, 1] for n in names])
    uv = np.array([c.obs[p][n][:2] for n in names])
    f, size, mid, best = c.f0[p][0], c.size[p], X.mean(0), None
    with np.errstate(divide='ignore', invalid='ignore'):
        for az in np.arange(0, 360, 15):
            for el in (0.02, 0.12, 0.3):
                for dist in distances:
                    a = math.radians(az)
                    C = mid + dist * np.array([math.sin(a) * math.cos(el), math.sin(el), math.cos(a) * math.cos(el)])
                    d = mid - C
                    cam = [*C, math.atan2(d[0], d[2]), math.asin(d[1] / np.linalg.norm(d)), 0, f]
                    q = pinhole(cam, X, size)
                    if not np.isfinite(q).all():
                        continue
                    e = q - uv
                    e = np.abs(e - np.median(e, 0)).sum()
                    if best is None or e < best[0]:
                        best = (e, cam)
    scale = np.array([1, 0.3, 1, 0.1, 0.1, 0.03, c.f0[p][1]])

    def res(x):
        q = x * scale
        return np.concatenate([((pinhole(q, X, size) - uv) / (size[0] / 1280 * 4)).ravel(), [(q[6] - f) / c.f0[p][1], x[5]]])

    cam = np.array(best[1])
    for _ in range(2):
        o = least_squares(res, cam / scale, loss='soft_l1', max_nfev=300)
        cam = o.x * scale
    return list(cam), o.cost


def solve(s, start=None, say=print):
    c, m = Clicks(s), s.clicks
    ph, names, idx = c.photos, c.names, {n: i for i, n in enumerate(c.names)}
    P0 = np.array([c.guess[n][0] for n in names], float)
    SP = np.array([c.guess[n][1] for n in names], float)
    cam_scale = np.array([1, 0.3, 1, 0.05, 0.05, 0.02, 300.0])
    hub_x = getattr(m, 'HUBX', (0.80, 0.02))                                         # the hubs' distance from the middle and its freedom

    start = start or ('last' if s.solved('cams', committed=False) else 'guess')
    old = {} if start == 'guess' else (s.solved('cams', committed=start == 'solved') or {})
    init = {}
    for p in ph:
        if p in old.get('cams', {}):
            init[p] = old['cams'][p][:7]
        else:
            init[p], cost = first_camera(c, p, getattr(m, 'DISTANCES', (3, 5, 8, 14, 25, 40)))
            say('start', p, round(cost, 1), np.round(init[p], 3).tolist())
    pts = {} if start == 'guess' else (s.solved('pts', committed=start == 'solved') or {})
    P1 = np.array([pts.get(n, P0[idx[n]]) for n in names])

    others, vehicles = sorted({c.vehicle[p] for p in ph} - {c.ref}), sorted(set(c.vehicle.values()))
    n_ride = 7 * len(ph)
    n_pts = n_ride + 2 * len(others)
    n_k1 = n_pts + P0.size
    n_hub = n_k1 + len(ph)
    n_plate = n_hub + 2 * len(vehicles)
    x0 = np.concatenate([np.array(init[p]) / cam_scale for p in ph]
                        + [np.zeros(n_pts - n_ride), ((P1 - P0) / SP).ravel(), np.zeros(n_plate + 6 * len(c.plates) - n_k1)])

    def unpack(x):
        C = {p: x[7 * i:7 * i + 7] * cam_scale for i, p in enumerate(ph)}
        L = {c.ref: np.zeros(2)}
        L.update({v: x[n_ride + 2 * i:n_ride + 2 * i + 2] * [0.02, 0.006] for i, v in enumerate(others)})
        K = {p: (x[n_k1 + i] * 0.05 if p in c.k1 else 0.0) for i, p in enumerate(ph)}
        H = {v: x[n_hub + 2 * i:n_hub + 2 * i + 2] * hub_x[1] for i, v in enumerate(vehicles)}
        return C, L, P0 + x[n_pts:n_k1].reshape(-1, 3) * SP, K, H

    pre = {}
    for p in ph:
        nn = list(c.obs[p])
        o = np.array([c.obs[p][n] for n in nn], float)
        pre[p] = dict(names=nn, at=np.array([idx[n[:-2]] for n in nn]), side=np.array([-1.0 if n.endswith('_R') else 1.0 for n in nn]),
                      body=np.array([n[:-2] not in c.wheels for n in nn]), uv=o[:, :2], sigma=o[:, 2] * c.size[p][0] / 1280 * 0.6,
                      hub=np.array([HUBS.get(n[:-2], -1) for n in nn]))

    def ride(X, l, body=True):
        Y = X.copy()
        Y[:, 1] = X[:, 1] + np.where(body, l[0] + l[1] * X[:, 2], 0)
        Y[:, 2] = X[:, 2] - np.where(body, l[1] * (X[:, 1] - c.ride_y), 0)
        return Y

    def points_px(p, C, L, Q, K, H):
        q = pre[p]
        X, h = Q[q['at']].copy(), H[c.vehicle[p]]
        X[:, 0] = np.where(q['hub'] >= 0, hub_x[0] + h[np.maximum(q['hub'], 0)], X[:, 0]) * q['side']
        return pinhole(C[p], ride(X, L[c.vehicle[p]], q['body']), c.size[p], K[p])

    def corners(x, k):
        i = n_hub + 2 * len(vehicles) + 6 * c.plates.index(k)
        return plate_corners(c.plate_at[k], c.plate_size(k), x[i:i + 6])

    def plate_px(x, p, C, L, K):
        return pinhole(C[p], ride(corners(x, c.plate[p][0]), L[c.vehicle[p]]), c.size[p], K[p])

    def res(x):
        C, L, Q, K, H = unpack(x)
        r = []
        for p in ph:
            r.append(((points_px(p, C, L, Q, K, H) - pre[p]['uv']) / pre[p]['sigma'][:, None]).ravel())
            r.append([C[p][5] / 0.03, (C[p][6] - c.f0[p][0]) / c.f0[p][1]])
        for p in c.plate:
            r.append(((plate_px(x, p, C, L, K) - np.array(c.plate[p][1], float)) / (c.size[p][0] / 1280 * 0.5)).ravel())
        r += [x[n_ride:n_pts], x[n_pts:n_k1] * 0.5, x[n_k1:]]
        return np.concatenate([np.asarray(q, float).ravel() for q in r])

    o = least_squares(res, x0, loss='soft_l1', f_scale=1.5, max_nfev=400, x_scale='jac')
    C, L, Q, K, H = unpack(o.x)
    say('cost', round(o.cost, 1), 'steps', o.nfev)
    say('ride', {v: (round(float(l[0]), 4), round(float(l[1]), 4)) for v, l in L.items()})
    say('hubs x', {v: np.round(hub_x[0] + h, 3).tolist() for v, h in H.items()})
    rms = {}
    for p in ph:
        e = points_px(p, C, L, Q, K, H) - pre[p]['uv']
        k = 1280 / c.size[p][0]
        b = np.hypot(*e.T) * k
        mm = 1000 * np.linalg.norm(np.array(C[p][:3]) - c.middle) / C[p][6]
        rms[p] = (math.sqrt((b ** 2).mean()), math.sqrt(((b / k) ** 2).mean()) * mm)
        worst = [(pre[p]['names'][i], *np.round(e[i] * k, 1).tolist()) for i in np.argsort(-b)[:5]]
        say(f'{p} f {round(C[p][6])} eye {np.round(C[p][:3], 2).tolist()} k1 {K[p]:.3f} rms {rms[p][0]:.2f} px of 1280 ({rms[p][1]:.1f} mm) worst', worst)
    for k in c.plates:
        px = {p: np.round(np.hypot(*(plate_px(o.x, p, C, L, K) - np.array(c.plate[p][1], float)).T) * 1280 / c.size[p][0], 1).tolist() for p in c.plate if c.plate[p][0] == k}
        say('plate', k, np.round(corners(o.x, k).mean(0), 4).tolist(), px)
    J = o.jac
    sd = np.sqrt(np.diag(np.linalg.pinv(J.T @ J)))[n_pts:n_k1].reshape(-1, 3) * SP
    for n in names:
        say(n, np.round(Q[idx[n]], 4).tolist(), '± mm', np.round(1000 * sd[idx[n]], 1).tolist())
    s.save('cams', {'cams': {p: [*map(float, C[p]), c.size[p]] for p in ph}, 'k1': K, 'ride': {p: list(map(float, L[c.vehicle[p]])) for p in ph}})
    s.save('pts', {n: list(map(float, Q[idx[n]])) for n in names})
    return dict(cost=o.cost, rms=rms, cams=C, points=dict(zip(names, Q)), k1=K)


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('--start', choices=('guess', 'last', 'solved'))
    a = a.parse_args()
    solve(Subject(a.id), a.start)

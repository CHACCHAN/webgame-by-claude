"""
The cabin keeps out of the wheel houses. A car's floor, bulkheads and trims are plain sheets that run from side to side; the
wheel houses (`skinkit.liner` and its like) stand in their way. `cut` takes away what of the cabin lies inside a house, so that
from the road only the house is seen round the wheel and from the seats only its back; `check` ends the build when a piece of
the cabin still lies where a tyre can come: at every height between hanging and the game's bump stop, the front wheels
from lock to lock.

A house is known by its own sheets (`mark`): seen from a point within, beside the hub, every direction meets it once. Frame: the
game's (x the car's left, y up, z ahead). numpy and Blender's ray tree only.
"""
import math
import os
import re

import numpy as np
from mathutils.bvhtree import BVHTree

GAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'frontend', 'src', 'game')
FINE, CLEAR, DROOP, BELOW = 0.020, 0.0025, 0.10, 0.30                       # m: the pieces looked at, the slit between cabin and house, how far a wheel hangs, how far the cut goes on under the house's open foot


def mark(soup, first, c):
    """the soup's items from `first` on are the sheets of a wheel house (left and right); c: a point in the left one, beside the hub"""
    for i in soup.items[first:]:
        i['house'] = tuple(np.asarray(c, float) * [1 if i['P'][:, 0].mean() > 0 else -1, 1, 1])


def _near(P, T, lo, hi):
    """which triangles' boxes meet the box lo … hi"""
    Q = P[T]
    return ((Q.min(1) <= hi) & (Q.max(1) >= lo)).all(1)


def _split(tri, lo, hi, fine):
    """a triangle (3 × n: place and what goes with it) in pieces whose edges are `fine` at most where they meet the box"""
    out, todo = [], [tri]
    while todo:
        t = todo.pop()
        p = t[:, :3]
        e = np.linalg.norm(p - np.roll(p, -1, 0), axis=1)
        k = int(e.argmax())
        if e[k] <= fine or (p.min(0) > hi).any() or (p.max(0) < lo).any():
            out.append(t)
            continue
        a, b, c = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
        m = 0.5 * (a + b)
        todo += [np.array([a, m, c]), np.array([m, b, c])]
    return out


def _outside(house):
    """→ f(points): how far beyond the house's sheets each lies, seen from its middle (metres, negative inside)"""
    P, T, b = [], [], 0
    for i in house['sheets']:
        P.append(i['P']); T.append(i['T'] + b); b += len(i['P'])
    P, T, c = np.concatenate(P), np.concatenate(T), house['c']
    bvh = BVHTree.FromPolygons(P.tolist(), T.tolist(), all_triangles=True)
    foot = P[P[:, 1] < P[:, 1].min() + 0.05]
    z0, z1, wall = foot[:, 2].min(), foot[:, 2].max(), np.abs(foot[:, 0]).min()

    def f(Q):
        out = np.empty(len(Q))
        for k, q in enumerate(Q):
            d = q - c
            n = float(np.linalg.norm(d))
            hit = bvh.ray_cast(c.tolist(), (d / max(n, 1e-9)).tolist())[3]
            out[k] = n - hit if hit is not None else max(z0 - q[2], q[2] - z1, wall - abs(q[0]))    # (through the open foot: straight on down)
        return out - CLEAR
    return f, P.min(0) - [0.02, BELOW, 0.02], P.max(0) + 0.02


def cut(soup):
    """what of the group `cabin` lies in a wheel house goes"""
    houses = {}
    for i in soup.items:
        if 'house' in i:
            houses.setdefault(i['house'], dict(c=np.array(i['house']), sheets=[]))['sheets'].append(i)
    if len(houses) != 4:
        raise RuntimeError(f'{len(houses)} wheel houses, not four: every maker of a house calls wheelhouse.mark')
    gone = 0.0
    for house in houses.values():
        f, lo, hi = _outside(house)
        for i in soup.items:
            if i['group'] != 'cabin' or not len(i['T']):
                continue
            hit = np.flatnonzero(_near(i['P'], i['T'], lo, hi))
            if not len(hit):
                continue
            W = np.concatenate([i['P'], i['N']] + ([] if i['uv'] is None else [i['uv']]), 1)
            keep, new = np.ones(len(i['T']), bool), []
            for t in hit:
                parts = _split(W[i['T'][t]], lo, hi, FINE)
                F = f(np.concatenate([p[:, :3] for p in parts])).reshape(-1, 3)
                if (F >= 0).all():
                    continue
                keep[t] = False
                for p, v in zip(parts, F):
                    if (v >= 0).all():
                        new.append(p)
                    elif (v > 0).any():                                     # the piece's corners outside and the two places where its edges leave
                        q = []
                        for a in range(3):
                            b = (a + 1) % 3
                            if v[a] >= 0:
                                q.append(p[a])
                            if (v[a] >= 0) != (v[b] >= 0):
                                q.append(p[a] + (p[b] - p[a]) * v[a] / (v[a] - v[b]))
                        new += [np.array([q[0], q[k], q[k + 1]]) for k in range(1, len(q) - 1)]
            if keep.all():
                continue
            before = _area(i['P'], i['T'])
            T, b = [i['T'][keep]], len(W)
            if new:
                N = np.concatenate(new)
                key, index = np.unique(np.round(N, 7), axis=0, return_inverse=True)
                W = np.concatenate([W, key])
                T.append(index.reshape(-1, 3) + b)
            T = np.concatenate(T)
            used, index = np.unique(T, return_inverse=True)
            W, T = W[used], index.reshape(-1, 3)
            n = W[:, 3:6] / np.maximum(np.linalg.norm(W[:, 3:6], axis=1), 1e-9)[:, None]
            i.update(P=W[:, :3], N=n, T=T, uv=None if i['uv'] is None else W[:, 6:])
            gone += before - _area(i['P'], T)
    print(f'TRIS the wheel houses took {gone * 1e4:.0f} cm² of the cabin')


def _area(P, T):
    return float(np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1).sum()) / 2


def _figures(name):
    """the game's: the front wheels' lock (radians), the bump stops (front, rear; metres)"""
    read = lambda *p: open(os.path.join(GAME, *p), encoding='utf-8').read()
    spec = re.search(rf'^  {name}: \{{.*?maxSteerDeg: ([\d.]+)', read('vehicle', 'carSpecs.ts'), re.S | re.M)
    stop = re.search(rf'\b{name}: \[([\d.]+), ([\d.]+)\]', read('render', 'rideClearance.ts'))
    if not spec or not stop:
        raise RuntimeError(f'{name}: no maxSteerDeg in carSpecs.ts or no bump stops in rideClearance.ts')
    return math.radians(float(spec[1])), (float(stop[1]), float(stop[2]))


def check(soup, name, wheels, y):
    """ends the build when a piece of the cabin lies in a tyre's way; the soup as it is built, wheels {'fl': (x, z), …}, y: the hubs' height"""
    lock, stops = _figures(name)
    found = []
    for w, (x, z) in wheels.items():
        rubber = np.concatenate([i['P'] for i in soup.items if i['node'] == f'spin_{w}' and i['mat'] == 'tire'])
        r, half = float(np.hypot(rubber[:, 1], rubber[:, 2]).max()), float(np.abs(rubber[:, 0]).max())
        front = w[0] == 'f'
        turns = np.linspace(-lock, lock, 15) if front else (0.0,)
        up, reach = stops[0 if front else 1], r + (half if front else 0.0)
        lo, hi = np.array([x - (reach if front else half), y - DROOP - r, z - reach]), np.array([x + (reach if front else half), y + up + r, z + reach])
        for i in soup.items:
            if i['group'] != 'cabin' or not len(i['T']):
                continue
            hit = _near(i['P'], i['T'], lo, hi)
            if not hit.any():
                continue
            Q = np.concatenate([np.vstack([p, p.mean(0)]) for t in i['T'][hit] for p in _split(i['P'][t], lo, hi, FINE)]) - [x, y, z]
            v = Q[:, 1] - np.clip(Q[:, 1], -DROOP, up)
            deep = max(float(np.minimum(half - np.abs(math.cos(a) * Q[:, 0] - math.sin(a) * Q[:, 2]), r - np.hypot(v, math.sin(a) * Q[:, 0] + math.cos(a) * Q[:, 2])).max()) for a in turns)
            if deep > 0:
                found.append(f'{i["mat"]} reaches {deep * 1000:.0f} mm into the way of {w}')
    if found:
        raise RuntimeError(f'{name}: the cabin stands in the wheels\' way: ' + '; '.join(sorted(set(found))))
    print(f'TRIS no part of the cabin in a tyre\'s way (lock {math.degrees(lock):.0f} degrees, stops {stops[0] * 1000:.0f} / {stops[1] * 1000:.0f} mm)')

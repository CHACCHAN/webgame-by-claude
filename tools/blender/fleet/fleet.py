"""
Builds the town's vehicles: `blender -b -P fleet.py -- [ids] --out <dir> [--render <dir>] [--views f34,r34]`. For every vehicle
`<id>.npz`: its corners (place, normal, share of the sky, place in the atlas, m to the nearest shut line, material, node, dice) and
triangles, near and from a dozen metres on; `tools/traffic-fleet.ts` packs them into the one file the game loads.
"""
import importlib
import json
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

import fleet_kit as F  # noqa: E402
import fleet_looks as FL  # noqa: E402
import fleet_parts as X  # noqa: E402
import panelkit as pk  # noqa: E402

IDS = ['taxi', 'cab', 'saloon', 'kei', 'keivan', 'hatchback', 'suv', 'minivan', 'van', 'scooter', 'truck', 'refuse', 'bus', 'lorry']


def weld(P, N, T, U):
    """corners that are the same are one"""
    key = np.round(np.column_stack([P * 20000, N * 400, U[:, :2] * 8192, U[:, 2] * 40000, U[:, 3:]])).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    T = inv.ravel()[T]
    ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 2] != T[:, 0])
    return P[first], N[first], T[ok], U[first]


INSIDE = {'cabin', 'cabin_grey', 'lining', 'seat', 'seat_grey', 'seat_blue', 'screen', 'cover_white', 'carton', 'crate', 'skin', 'hair', 'hair_grey', 'cloth0', 'cloth1', 'cloth2', 'cloth3', 'cloth4', 'cloth5', 'uniform', 'glove', 'mask', 'lip', 'floor_grey'}


def arrays(v, rays):
    """everything as one list of corners; panes last"""
    items = sorted((it for it in v.soup.items if it['mat']), key=lambda it: FL.L[it['mat']]['see'] > 0)
    P, N, T, U, b = [], [], [], [], 0
    panes = 0
    for it in items:
        node = 0 if it['node'] == 'body' else 1 + int(it['node'][5:])
        n = len(it['P'])
        u = np.column_stack([it['uv'], np.full(n, FL.NAMES.index(it['mat'])), np.full(n, node)])
        P.append(it['P']); N.append(it['N']); T.append(it['T'] + b); U.append(u); b += n
        if FL.L[it['mat']]['see'] > 0:
            panes += len(it['T'])
    P, N, T, U = np.concatenate(P), pk.unit(np.concatenate(N)), np.concatenate(T), np.concatenate(U)
    # (only fronts are drawn: a triangle faces the way its corners say)
    face = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    turn = (face * (N[T[:, 0]] + N[T[:, 1]] + N[T[:, 2]])).sum(1) < 0
    T[turn] = T[turn][:, ::-1]
    see = np.array([FL.L[n]['see'] > 0 for n in FL.NAMES])
    solid = T[~see[U[T[:, 0], 4].astype(int)]]
    ground = np.array([(-20, 0, -20), (20, 0, -20), (20, 0, 20), (-20, 0, 20)], float)
    bvh = BVHTree.FromPolygons(np.concatenate([P, ground]).tolist(), np.concatenate([solid, np.array([(0, 2, 1), (0, 3, 2)]) + len(P)]).tolist(), all_triangles=True)
    P, N, T, U = weld(P, N, T, U)
    sky = pk.sky_share(bvh, P, N, rays, 0.7, 0.004)
    # (a corner of the paint under the edge of a bright frame sees nothing, the next one is a hand's breadth away, and between the two lay a dark wedge
    # on a white nose: such a corner is asked again from in front of the frame)
    hid = (np.array([FL.L[n]['paint'] > 0 for n in FL.NAMES])[U[:, 4].astype(int)]) & (sky < 0.6)
    if hid.any():
        sky[hid] = np.maximum(sky[hid], pk.sky_share(bvh, P[hid], N[hid], rays, 0.7, 0.016))
    # (what stands in a cabin has the light of its windows and not of the whole sky, however far it is from the next thing: a taxi's white covers glared)
    within = np.array([n.split('_lit')[0] in INSIDE for n in FL.NAMES])[U[:, 4].astype(int)]
    if v.id != 'scooter' and within.any():
        room = BVHTree.FromPolygons(P.tolist(), T[~see[U[T[:, 0], 4].astype(int)]].tolist(), all_triangles=True)
        sky[within] = np.minimum(sky[within], pk.sky_share(room, P[within], N[within], rays, 4.0, 0.004))
    order = np.argsort(see[U[T[:, 0], 4].astype(int)], kind='stable')
    T = T[order]
    return dict(P=P.astype(np.float32), N=N.astype(np.float32), T=T.astype(np.uint32), U=U.astype(np.float32), sky=sky.astype(np.float32), panes=int(see[U[T[:, 0], 4].astype(int)].sum()))


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    get = lambda k, d=None: args[args.index(k) + 1] if k in args else d
    ids = [a for i, a in enumerate(args) if not a.startswith('--') and (i == 0 or not args[i - 1].startswith('--'))] or IDS
    out, pics, views = get('--out'), get('--render'), get('--views')
    X.load_atlas(out)
    # (pictures only: `--pictures`; also of what one sees from a dozen metres on: `--rough`)
    for id in ids:
        mod = importlib.import_module(id)
        res = {}
        for rough in (False, True):
            t = time.time()
            F.set_level(rough)
            v = mod.build()
            v.soup.items = [it for it in v.soup.items if it['mat']]
            by = {}
            for it in v.soup.items:
                by[it['mat']] = by.get(it['mat'], 0) + len(it['T'])
            print(f'{id} {"rough" if rough else "fine"}: {v.soup.tris()} triangles, {time.time() - t:.1f} s;', ', '.join(f'{k} {n}' for k, n in sorted(by.items(), key=lambda q: -q[1])[:14]), flush=True)
            if pics and (not rough or '--rough' in args):
                import fleet_preview as V
                V.scene()
                V.build(v, mod.PAINT, f'{out}/atlas.png')
                zz = np.concatenate([it['P'][:, 2] for it in v.soup.items])
                for name in (views or 'f34,r34').split(','):
                    V.shoot(f'{pics}/{id}-{name}{"-rough" if rough else ""}.jpg', *V.VIEWS[name], long=float(np.ptp(zz)))
                if '--pictures' in args:
                    if '--rough' not in args:
                        break
                    continue
            a = arrays(v, 16 if rough else 32)
            res |= {f'{"r" if rough else "f"}_{k}': q for k, q in a.items()}
        if res:
            info = dict(id=id, wheel=v.wheel, lamps=getattr(v, 'lamps', {}), box=[float(q) for q in (*res['f_P'].min(0), *res['f_P'].max(0))])
            np.savez(f'{out}/{id}.npz', **res)
            json.dump(info, open(f'{out}/{id}.json', 'w'))
    json.dump(dict(names=FL.NAMES, looks=FL.L, picks=FL.PICKS), open(f'{out}/looks.json', 'w'))


main()

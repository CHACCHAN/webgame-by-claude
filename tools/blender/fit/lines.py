"""
lines.py: the lines a model is cut along, against each other and against the photographs.

  lines.py <id> closed [panel …]             a car's own lines and panels without Blender (seconds): where a panel's edge does not close
                                             (gap in mm), where a line leaves the surface; draws every panel's loop flat into
                                             FIT_HOME/<id>/looks/loops.jpg and keeps the lines for cmp.py --lines panels:…
  lines.py <id> gaps [line …] [--from wires|panels] [--reach 14] [--src glb]
                                             every shut line against every photograph that sees it: how far the dark valley in the
                                             picture lies beside the line, in mm on the surface (+ = to the left of the line's
                                             direction, seen from outside) at nine places; MEAN of the photos that agree

A good number: |mean| under 1.5 mm in the long-lens photos. A line that is off in ALL photos by the same amount is wrong; one
that is off in one photo has met a reflection or that photo's camera. `gaps` reads only dark lines (shut lines): outlines and
lamp edges are left to curv.py and to the eye (cmp.py --lines). Too great a --reach finds the neighbouring line.
"""
import argparse
import importlib
import os
import sys
import types

from subject import BLENDER, Subject
import cv2
import numpy as np
from numba import njit
from scipy.spatial import cKDTree

import camera
from geom import cast, tangents


# ------------------------------------------------------------------ the car's own lines, without Blender

class _Nothing(types.ModuleType):
    """stands in for bpy and mathutils, whose names the kits only mention when they are read in"""

    def __getattr__(self, k):
        if k.startswith('__'):
            raise AttributeError(k)
        return type(k, (), {})


def panels(s):
    """(<id>_panels, panelkit) read in without Blender"""
    for m in ('bpy', 'bmesh', 'mathutils', 'mathutils.bvhtree', 'mathutils.geometry', 'mathutils.kdtree'):
        sys.modules.setdefault(m, _Nothing(m))
    sys.path.insert(0, os.environ.get('FIT_KITS') or str(BLENDER / 'cars'))
    sys.dont_write_bytecode = True
    return importlib.import_module(s.id + '_panels'), importlib.import_module('panelkit')


class _Stop(Exception):
    pass


def closed(s, names, say=print):
    P, pk = panels(s)
    L = P.lines()
    s.work.mkdir(parents=True, exist_ok=True)
    np.savez(s.work / 'lines.npz', **L)
    for k, q in L.items():
        lost = int(np.isnan(q).any(1).sum())
        say(f'{k:14s} {len(q):4d} points ' + (f'{lost} LEAVE THE SURFACE ' if lost else '') + '(%.3f, %.3f, %.3f) → (%.3f, %.3f, %.3f)' % (*q[0], *q[-1]))
    loops, open_ = {}, 0

    def flat(body, chart, outer, holes=(), creases=(), **_):
        loops[now] = ([chart.uv(np.asarray(p, float)) for p, _ in outer], [chart.uv(np.vstack([np.asarray(p, float) for p, _ in h])) for h in holes],
                      [chart.uv(np.asarray(r, float)) for c in creases for r in (c if isinstance(c, list) else [c[0]])])
        nonlocal open_
        for i, (p, _) in enumerate(outer):
            j = (i + 1) % len(outer)
            a, b = np.asarray(p)[-1], np.asarray(outer[j][0])[0]
            g = np.linalg.norm(a - b)
            if not g < 1e-3:
                open_ += 1
                say(f'  {now}: run {i} ends {1000 * g:.1f} mm from where run {j} begins: {np.round(a, 3).tolist()} {np.round(b, 3).tolist()}')
        raise _Stop

    keep, pk.panel = pk.panel, flat
    for now in names or [n for n in P.PARTS if hasattr(P, n)]:
        try:
            getattr(P, now)(L)
        except _Stop:
            pass
    pk.panel = keep
    if loops:
        ims = [_loop_picture(n, *q) for n, q in loops.items()]
        ims += [np.full_like(ims[0], 255)] * (-len(ims) % 3)
        cv2.imwrite(str(s.out('loops.jpg')), np.vstack([np.hstack(ims[i:i + 3]) for i in range(0, len(ims), 3)]))
    say(f'{len(L)} lines, {len(loops)} panels, {open_} open places; {s.out("loops.jpg")}')
    return open_


def _loop_picture(name, runs, holes, creases):
    im = np.full((620, 820, 3), 255, np.uint8)
    whole = lambda q: q[np.isfinite(q).all(1)]
    A = np.vstack([whole(q) for q in runs])
    lo, hi = A.min(0), A.max(0)
    k = min(760 / (hi - lo)[0], 560 / (hi - lo)[1])
    px = lambda q: (np.stack([30 + (q[:, 0] - lo[0]) * k, 590 - (q[:, 1] - lo[1]) * k], 1) * 8).astype(np.int32)
    inks = [(0, 0, 220), (0, 140, 0), (220, 0, 0), (0, 140, 220), (180, 0, 180), (120, 120, 0)]
    for q, ink, w in [(q, (190, 190, 190), 1) for q in creases] + [(q, (0, 0, 0), 2) for q in holes] + [(q, inks[i % 6], 2) for i, q in enumerate(runs)]:
        if len(whole(q)):
            cv2.polylines(im, [px(whole(q))], False, ink, w, cv2.LINE_AA, 3)
    for i, q in enumerate(runs):
        if len(whole(q)):
            cv2.putText(im, str(i), tuple(int(v) for v in px(whole(q))[0] // 8 + [3, -3]), 0, .5, inks[i % 6], 1, cv2.LINE_AA)
    cv2.putText(im, name, (8, 18), 0, .6, (0, 0, 0), 1, cv2.LINE_AA)
    return im


# ------------------------------------------------------------------ the lines against the photographs

@njit(cache=True)
def _valley(c):
    """the cheapest way through c, a column a step"""
    n, m = c.shape
    cost, back = c.copy(), np.zeros((n, m), np.int64)
    for a in range(1, n):
        for j in range(m):
            best, at = 1e18, j
            for k in range(max(0, j - 4), min(m, j + 5)):
                w = cost[a - 1, k] + .004 * abs(k - j)
                if w < best:
                    best, at = w, k
            cost[a, j], back[a, j] = c[a, j] + best, at
    path = np.zeros(n, np.int64)
    path[-1] = j = int(np.argmin(cost[-1]))
    for a in range(n - 1, 0, -1):
        path[a - 1] = j = back[a, j]
    return path


def gaps(s, lines, items, reach=14.0, say=print, photos=None):
    """{line: (mean offset at every point mm, {photo: offsets})}"""
    photos = photos or camera.load(s)
    body = [i for i in items if not __import__('soft').rolls(i) and len(i[2])]
    V, N = np.concatenate([i[0] for i in body]), np.concatenate([i[1] for i in body])
    T = np.concatenate([i[2] + n for i, n in zip(body, np.cumsum([0] + [len(i[0]) for i in body[:-1]]))])
    skin = [i for i in body if i[3] == 'paint'] or body
    tree, sn = cKDTree(np.concatenate([i[0] for i in skin])), np.concatenate([i[1] for i in skin])
    grey, out = {}, {}
    for name, P in lines.items():
        P = P[np.isfinite(P).all(1)]
        P = P[::max(1, len(P) // 40)]
        if len(P) < 5:
            continue
        _, near = tree.query(P, k=8)
        M = sn[near].mean(1)
        M /= np.maximum(np.linalg.norm(M, axis=1, keepdims=True), 1e-9)              # the surface's normal along the line
        X = np.cross(M, tangents(P))
        X /= np.linalg.norm(X, axis=1, keepdims=True)
        rows = {}
        for key, p in photos.items():
            if p.path is None:
                continue
            for side in (1, -1) if P[:, 0].max() > .3 else (1,):
                mk = np.array([side, 1, 1.0])
                v = p.eye() * mk - P
                far = np.linalg.norm(v, axis=1)
                v /= far[:, None]
                uv = p.project(P * mk)
                i = np.where(((v * M).sum(1) > .22) & (uv > reach + 5).all(1) & (uv < [p.W - reach - 5, p.H - reach - 5]).all(1))[0]
                if len(i) < 5:
                    continue
                i = max(np.split(i, np.where(np.diff(i) > 1)[0] + 1), key=len)       # the longest piece in one go
                if len(i) < 5:
                    continue
                away = min(3.0, far.min() * .9)
                d, _ = cast(P[i] * mk + v[i] * mk * away, -v[i] * mk, V, T, near=0.0)
                hidden = d < away - .06                                              # something of the subject stands before it
                if hidden.mean() > .3:
                    continue
                if key not in grey:
                    grey[key] = cv2.GaussianBlur(cv2.cvtColor(p.image(), cv2.COLOR_BGR2GRAY).astype(float), (0, 0), 0.8)
                t = tangents(uv[i])
                across = np.arange(-reach, reach + .25, .5)
                q = uv[i][:, None] + np.stack([-t[:, 1], t[:, 0]], 1)[:, None] * across[None, :, None]
                G = cv2.remap(grey[key], q[..., 0].astype(np.float32), q[..., 1].astype(np.float32), cv2.INTER_LINEAR)
                even = lambda g, n: np.convolve(np.pad(g, n // 2, 'edge'), np.ones(n) / n, 'valid')
                dark = np.array([even(g, 21) - even(g, 3) for g in G]) / np.maximum(G.mean(1, keepdims=True), 25)
                path = _valley(-dark)
                n = np.arange(len(path))
                O, D = p.ray(q[n, path])
                O, D = O * mk, D * mk
                H = O + D * ((((P[i] - O) * M[i]).sum(1)) / (D * M[i]).sum(1))[:, None]       # on the plane that touches the surface there
                r = np.full(len(P), np.nan)
                r[i] = np.where((dark[n, path] > .10) & ~hidden & (np.abs(across[path]) < reach - 1), ((H - P[i]) * X[i]).sum(1) * 1e3, np.nan)
                if np.isfinite(r).sum() >= 5:
                    rows[key + ('' if side > 0 else ' R')] = r
        if not rows:
            say(f'{name}: no photograph shows it')
            continue
        A = np.array(list(rows.values()))
        with np.errstate(all='ignore'):
            import warnings
            warnings.simplefilter('ignore', RuntimeWarning)
            good = np.where(np.abs(A - np.nanmedian(A, 0)) < 4.0, A, np.nan)
            mean = np.where(np.isfinite(good).sum(0) >= min(2, len(A)), np.nanmean(good, 0), np.nan)
        at = np.linspace(0, len(P) - 1, 9).round().astype(int)
        show = lambda r: ' '.join('    .' if np.isnan(v) else f'{v:5.1f}' for v in r[at])
        say(f'{name}  {np.round(P[0], 2).tolist()} → {np.round(P[-1], 2).tolist()}  + is towards {np.round(X[len(X) // 2], 1).tolist()}')
        for k, r in rows.items():
            say(f'   {k:7s} {show(r)}')
        say(f'   MEAN    {show(mean)}   ' + (f'|mean| {np.nanmean(np.abs(mean)):.1f} mm' if np.isfinite(mean).any() else 'no place that the photos agree on'))
        out[name] = (mean, rows)
    return out


if __name__ == '__main__':
    import soft
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('what', choices=('closed', 'gaps'))
    a.add_argument('names', nargs='*')
    a.add_argument('--from', dest='source', choices=('wires', 'panels'), default='wires')
    a.add_argument('--reach', type=float, default=14.0)
    a.add_argument('--src', default='glb')
    a = a.parse_intermixed_args()
    s = Subject(a.id)
    if a.what == 'closed':
        sys.exit(1 if closed(s, a.names) else 0)
    if a.source == 'panels':
        if not (s.work / 'lines.npz').exists():
            sys.exit(f'no lines of the panels yet: lines.py {a.id} closed makes them')
        L = {k: v for k, v in np.load(s.work / 'lines.npz').items()}
        names = a.names or list(L)
    else:
        L = {k: np.array(v) for k, v in (s.solved('wires') or {}).items()}
        dark = {n for n, q in s.trace.CURVES.items() if any(isinstance(v, tuple) and v[1] == 'gap' for v in q.values())}
        names = a.names or [n for n in L if n in dark]
    unknown = [n for n in names if n not in L]
    if unknown:
        sys.exit(f'no line {" ".join(unknown)}; there are: {" ".join(sorted(L))}')
    gaps(s, {n: L[n] for n in names}, soft.scene(a.src, s), a.reach)

"""
curv.py <id> [names …] [--model SPEC|none] [--skip photo,…]: lines traced in several photographs (trace.py) → lines in space.

Each trace is first moved onto the line in the picture (geom.snap), then a line in space is looked for whose pictures
lie on all traces: its depth along the first photo's rays by dynamic programming, then a least-squares spline. The
sides are mirrored: every line comes out on the subject's left side (x > 0).

trace.py: CURVES = {name: {photo: (side, kind, [(u, v), …][, w]), …, options}}; the pixels are those of SIZE in clicks.py.
  photo   'n07', or 'n07/2' for the same photo's other side;  side 'L' / 'R': the subject's side it shows
  kind    'gap' dark line, 'lite' bright line, 'edge' strongest step ('edge+' / 'edge-' one direction only), 'raw' as clicked
  w       how far (pixels to each side) the trace may be moved
  options first: the photo whose trace is followed;  knots: the spline's coefficients;  w: the same for all photos, in mm;
          near: a rough line in space;  noskin: True = do not lean on the present model

--model: what the depth leans on where the photos say little (soft.py's sources: glb, parts:<folder>, npz:<file>).
Default: the subject's GLB in the game, if there is one. A line seen in one photo only needs it.
Writes solved/wires.json {name: [[x, y, z], …]} and solved/traces.json (the moved traces, for joint.py and icp.py) and
prints rms / worst error in mm for every photo. A good number: under 2 mm in the long-lens photos, 5–15 mm in the rest;
joint.py then brings it down.
"""
import argparse
import multiprocessing as mp
import os

for _n in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS'):                               # five processes, one thread each
    os.environ[_n] = '1'
from subject import Subject
import cv2
import numpy as np
from scipy.interpolate import BSpline
from scipy.ndimage import median_filter

import camera
from geom import cast, dense, segdist, signed, snap, tangents

BOX = ((-0.95, 0.05, -2.45), (1.05, 1.42, 2.45))                                    # where a line may lie; BOX in clicks.py for another size
OPTIONS = ('near', 'knots', 'w', 'first', 'noskin')
FIT = 1.5                                                                            # the robust cost's turning point


def _basis(m, K):
    return BSpline.design_matrix(np.linspace(0, 1, m), np.r_[[0] * 4, np.linspace(0, 1, K - 2)[1:-1], [1] * 4], 3).toarray()


def _descend(rows, x, rounds, stop):
    """Levenberg–Marquardt on rows(x) → (residuals, jacobian) with a robust cost"""
    cost = lambda r: (2 * FIT * FIT * (np.sqrt(1 + (r / FIT) ** 2) - 1)).sum()
    r, J = rows(x)
    c0, lam = cost(r), 1e-3
    for _ in range(rounds):
        w = 1 / np.sqrt(1 + (r / FIT) ** 2)
        H = J.T @ (J * w[:, None])
        dx = -np.linalg.solve(H + lam * np.diag(np.diag(H) + 1e-6), J.T @ (r * w)).reshape(x.shape)
        r2, J2 = rows(x + dx)
        c1 = cost(r2)
        if c1 < c0:
            x, r, J, lam = x + dx, r2, J2, max(lam * 0.3, 1e-7)
            done, c0 = (c0 - c1) < stop * c0, c1
            if done:
                break
        else:
            lam *= 6
            if lam > 1e7:
                break
    return x


def solve(traces, photos, first, near=None, knots=None, box=BOX, skin=None, n=420, reach=0.06):
    """traces {photo key: (±1 side, pixels (N, 2))}; first = the photo whose trace is followed → (line in space, {photo: (rms, worst) mm})"""
    of = lambda k: photos[k.split('/')[0]]
    box = np.asarray(box, float)
    side, T0 = traces[first]
    p0 = of(first)
    px = np.linalg.norm(np.diff(T0, axis=0), axis=1).sum()
    m = int(np.clip(px / 8, 24, 150))
    U = dense(T0, px / m)
    m = len(U)
    mirror = np.array([side, 1, 1.0])
    O0, D0 = p0.ray(U)
    O, D = O0 * mirror, D0 * mirror
    lo, hi = np.zeros(m), np.full(m, 1e9)                                            # the part of every ray inside the box
    for j in range(3):
        with np.errstate(divide='ignore', invalid='ignore'):
            a, b = (box[0, j] - O[j]) / D[:, j], (box[1, j] - O[j]) / D[:, j]
        lo, hi = np.maximum(lo, np.minimum(a, b)), np.minimum(hi, np.maximum(a, b))
    g = np.linspace(lo.min(), max(hi.max(), lo.min() + 0.1), n)
    st = g[1] - g[0]
    X = O + D[:, None] * g[None, :, None]
    c = np.zeros((m, n))
    bad = (g[None] < lo[:, None] - 0.02) | (g[None] > hi[:, None] + 0.02)

    prior = None
    if skin is not None:                                                             # the present model along the first photo's rays
        h, _ = cast(O0, D0, *skin)
        ok = np.isfinite(h) & (h < np.nanmedian(h) + 1.2) if np.isfinite(h).any() else np.zeros(m, bool)
        if ok.sum() >= 3:
            i = np.arange(m)
            prior = np.interp(i, i[ok], median_filter(h[ok], 5, mode='nearest'))
            c += np.minimum(((g[None] - prior[:, None]) / reach) ** 2, 400)
    data = {}
    for k, (s2, T) in traces.items():
        if k == first:
            continue
        p, mk = of(k), np.array([s2, 1, 1.0])
        mm = 1000 * np.linalg.norm(X[:, ::20].mean((0, 1)) * mk - p.C) / p.f
        data[k] = (p, mk, np.asarray(T, float), mm)
        d, over = segdist(p.project(X * mk), T)
        d = d * mm
        c += np.where(over, np.minimum((d / 4) ** 2 * 0.05, 6), np.minimum((d / 4) ** 2, 60))
    ref = dense(np.asarray(near, float), 0.02) if near is not None else None
    if ref is not None:
        c += np.minimum((np.sqrt(((X[:, :, None] - ref[None, None]) ** 2).sum(3).min(2)) / 0.04) ** 2, 30)
    c[bad] += 200

    seg = np.linalg.norm(U[1:] - U[:-1], axis=1).mean() * np.linalg.norm(O - p0.middle) / p0.f
    R = int(min(40, max(6, 4 * seg / st)))
    jump = lambda q: (q * st / seg) ** 2 * 0.12
    acc, back = c[0].copy(), []
    for a in range(1, m):
        cand = np.full((2 * R + 1, n), 1e12)
        for q in range(-R, R + 1):
            if q > 0:
                cand[q + R, q:] = acc[:n - q] + jump(q)
            elif q < 0:
                cand[q + R, :q] = acc[-q:] + jump(q)
            else:
                cand[R] = acc
        b = cand.argmin(0)
        back.append(b - R)
        acc = c[a] + cand[b, np.arange(n)]
    j = int(acc.argmin())
    path = [j]
    for b in back[::-1]:
        j = j - b[j]
        path.append(j)
    s0 = g[np.array(path[::-1])]

    # 1. the depth along the first photo's rays, a spline
    K = knots or int(np.clip(m / 7, 5, 14))
    B = _basis(m, K)
    d2 = np.zeros((m - 2, m))
    for i in range(m - 2):
        d2[i, i:i + 3] = [1, -2, 1]
    stiff = 6.0 / seg * np.sqrt(20.0 / m)

    def rows(x):
        s = B @ x
        A, r, J = O + D * s[:, None], [], []
        for p, mk, T, mm in data.values():
            q = p.project(A * mk)
            e, over, nn = signed(q, T, True)
            w = mm / 2.0 * np.sqrt(60 / m) * np.where(over, 0.02, 1)
            de = ((p.project((A + D * 2e-4) * mk) - q) * nn).sum(1) / 2e-4
            r.append(e * w)
            J.append(B * (de * w)[:, None])
        if prior is not None:
            w = (0.12 if data else 6.0) / 0.05 * np.sqrt(60 / m)
            r.append((s - prior) * w)
            J.append(B * w)
        r.append((d2 @ A * stiff / seg * 0.35).ravel())
        J.append(np.stack([(d2 @ (B * D[:, j:j + 1])) * stiff / seg * 0.35 for j in range(3)], 1).reshape(-1, K))
        if ref is not None:
            v = A[:, None] - ref[None]
            v = v[np.arange(m), (v ** 2).sum(2).argmin(1)]
            l = np.maximum(np.linalg.norm(v, axis=1), 1e-9)
            r.append(l / 0.03 * 0.3)
            J.append(B * ((v * D).sum(1) / l / 0.03 * 0.3)[:, None])
        return np.concatenate(r), np.vstack(J)

    x = _descend(rows, np.linalg.solve(B.T @ B + 1e-3 * np.eye(K), B.T @ s0), 80, 1e-5)
    A1 = O + D * (B @ x)[:, None]

    # 2. a free line in space, held along its length, all photos alike
    data[first] = (p0, mirror, np.asarray(T0, float), 1000 * np.linalg.norm(A1.mean(0) * mirror - p0.C) / p0.f)
    K = int(np.clip(1.5 * K, 6, 40))
    B = _basis(m, K)
    C = np.linalg.solve(B.T @ B + 1e-6 * np.eye(K), B.T @ A1)
    A1 = B @ C
    t1, step = tangents(A1), np.eye(3) * 2e-4

    def rows(C):
        A, r, J = B @ C, [], []
        for p, mk, T, mm in data.values():
            q = p.project(A * mk)
            e, over, nn = signed(q, T, True)
            w = mm / 2.0 * np.sqrt(60 / m) * np.where(over, 0.01, 1)
            G = np.stack([((p.project((A + step[j]) * mk) - q) * nn).sum(1) / 2e-4 for j in range(3)], 1)
            r.append(e * w)
            J.append((B[:, :, None] * (G * w[:, None])[:, None, :]).reshape(m, -1))
        d, w = A - A1, 1 / 0.004 * np.sqrt(60 / m)
        r.append((d * t1).sum(1) * w)
        J.append((B[:, :, None] * (t1 * w)[:, None, :]).reshape(m, -1))
        r.append((d / 0.030 * np.sqrt(20 / m)).ravel())
        J.append(np.kron(B, np.eye(3)) / 0.030 * np.sqrt(20 / m))
        r.append((d2 @ d * 0.35 * stiff / seg).ravel())
        J.append(np.kron(d2 @ B, np.eye(3)) * 0.35 * stiff / seg)
        return np.concatenate(r), np.vstack(J)

    A = B @ _descend(rows, C, 40, 1e-4)
    rms = {}
    for k, (p, mk, T, mm) in data.items():
        e, over = signed(p.project(A * mk), T)
        e = e[~over] * mm
        rms[k] = (float(np.sqrt((e ** 2).mean())), float(np.abs(e).max())) if len(e) else (0.0, 0.0)
    return A, rms


_job = {}                                                                            # what the worker processes share by fork


def _one(name):
    q, photos = _job['curves'][name], _job['photos']
    traces, keep = {}, {}
    for k, v in q.items():
        if k in OPTIONS or k.split('/')[0] in _job['skip']:
            continue
        side, kind, pts = v[:3]
        p = photos[k.split('/')[0]]
        w = v[3] if len(v) > 3 else max(3.0, q.get('w', 7.0) / p.mm())
        T = snap(p.image(), pts, kind, w)
        traces[k] = (1 if side == 'L' else -1, T)
        keep[k] = [side, T.tolist()]
    skin = None if q.get('noskin') else _job['skin']
    if not traces or (len(traces) < 2 and q.get('near') is None and skin is None):
        return name, None, None, keep
    A, rms = solve(traces, photos, q.get('first', next(iter(traces))), q.get('near'), q.get('knots'), _job['box'], skin)
    return name, A, rms, keep


def skin_of(s, spec):
    """(vertices, triangles) of the present model's body, or None"""
    if spec == 'none' or (spec is None and s.model() is None):
        return None
    import soft
    body = [i for i in soft.scene(spec or 'glb', s) if not soft.rolls(i)]
    outer = [i for i in body if i[3] in soft.SKIN]
    V, T, n = [], [], 0
    for P, _, t, *_ in outer or body:
        V.append(P)
        T.append(t + n)
        n += len(P)
    return np.concatenate(V), np.concatenate(T)


def run(s, names=(), model=None, skip=(), say=print, jobs=5):
    curves = s.trace.CURVES
    wires, traces = s.solved('wires', committed=False) or {}, s.solved('traces', committed=False) or {}
    skin = skin_of(s, model)
    if skin is None:
        say('no present model to lean on: a line needs two photographs')
    _job.update(curves=curves, photos=camera.load(s), skip=set(skip), skin=skin, box=s.option('BOX', BOX))
    cv2.setNumThreads(1)
    segdist(np.zeros((1, 2)), np.ones((2, 2)))                                       # compiled once, before the processes part
    with mp.get_context('fork').Pool(jobs) as pool:
        out = pool.map(_one, list(names) or list(curves), chunksize=1)
    rms = {}
    for name, A, r, keep in out:
        traces[name] = keep
        if A is None:
            say(name, 'needs two photographs, or --model')
            continue
        wires[name], rms[name] = A.tolist(), r
        ends = ' '.join('(%.3f,%.3f,%.3f)' % tuple(A[i]) for i in np.linspace(0, len(A) - 1, 5).astype(int))
        say(f'{name:8s} {np.linalg.norm(np.diff(A, axis=0), axis=1).sum():.3f} m', ' '.join(f'{k}:{a:.1f}/{b:.0f}' for k, (a, b) in r.items()), '|', ends)
    s.save('wires', wires)
    s.save('traces', traces)
    return rms


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('names', nargs='*')
    a.add_argument('--model')
    a.add_argument('--skip', default='')
    a = a.parse_args()
    run(Subject(a.id), a.names, a.model, a.skip.split(','))

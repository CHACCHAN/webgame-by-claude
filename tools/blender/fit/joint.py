"""
joint.py <id> [rounds, 6 is enough] [--quiet]: cameras, points, plates and all traced lines solved in one go (Gauss–Newton on
the normal equations). Reads clicks.py and the working folder's cams, pts, wires, traces (after ba.py and curv.py), writes
them back. The Supra: 10 seconds. It prints for every line and photo rms / worst in mm: the numbers to judge by.

Priors a subject may give in clicks.py:
  FIX    {line: [(axis 0–2, share along the line 0…1 or 'max', value, sigma)]}   a published height or width
  CENTRE {photo: [(u, v), …]}   the outline that lies over the middle line (roof): becomes the line 'CL', x = 0
  DROP   {(line, photo)} observations left out;  SKIP {line} lines left out;  SIG {photo: mm} how far a photo is trusted
  K1SD   {photo: sigma of k1};  CAMY {photo: (eye height, sigma)};  ROLL {vehicle: sigma};  WX {vehicle: (hub's x, freedom)}
"""
import argparse
import time

from subject import Subject
import numpy as np

import camera
from ba import Clicks, HUBS, plate_corners
from camera import pinhole
from geom import dense, length, signed, snap, spline, tangents

SCALE = np.array([0.1, 0.05, 0.1, 0.005, 0.005, 0.005, 100.0, 0.02])                 # one unit of a camera's eight numbers
RIDE = [0.02, 0.006, 0.02]


def solve(s, rounds=6, quiet=False, say=print):
    c, m = Clicks(s), s.clicks
    opt = lambda name, default: getattr(m, name, default)
    raw = {n: s.solved(n, committed=False) for n in ('cams', 'pts', 'wires', 'traces')}
    if None in raw.values():
        raise SystemExit('run ba.py and curv.py first')
    keys, ref, of = c.photos, c.ref, c.vehicle
    photos = camera.load(s)
    others, vehicles = sorted(set(of.values()) - {ref}), sorted(set(of.values()))
    drop, trust, fix, roll = opt('DROP', set()), opt('SIG', {}), opt('FIX', {}), opt('ROLL', {})
    k1sd = {k: opt('K1SD', {}).get(k, 0.05) for k in keys}
    scale = {k: SCALE * np.r_[np.ones(7), k1sd[k] / 0.05] for k in keys}
    hub_x = lambda v: opt('WX', {}).get(v, (0.80, 0.02))

    # ---- the state
    cam = {k: np.r_[raw['cams']['cams'][k][:7], raw['cams']['k1'].get(k, 0.0)] for k in keys}
    three = lambda l: np.r_[l, np.zeros(3 - len(l))]
    ride = {v: three(raw['cams']['ride'][next(k for k in keys if of[k] == v)]) for v in others}
    ride[ref] = np.zeros(3)
    hub = {v: np.zeros(2) for v in vehicles}
    point = {n: np.array(raw['pts'].get(n, c.guess[n][0]), float) for n in c.names}
    plate = {k: np.zeros(6) for k in c.plates}

    def proj(q, l, X, size, body=True):
        if body:
            X = np.stack([X[..., 0] - l[2] * (X[..., 1] - c.ride_y), X[..., 1] + l[0] + l[1] * X[..., 2] + l[2] * X[..., 0], X[..., 2] - l[1] * (X[..., 1] - c.ride_y)], -1)
        return pinhole(q, X, size, q[7])

    mm = {k: 1000 * np.linalg.norm(cam[k][:3] - c.middle) / cam[k][6] for k in keys}
    sigma = {k: trust.get(k, max(2.0, 1.2 * mm[k])) for k in keys}
    line, base, seen = {}, {}, []                                                    # coefficients, basis, (line, photo, side, trace)
    names = [n for n in raw['traces'] if n in raw['wires'] and n not in opt('SKIP', set())]
    for n in names:
        W = np.array(raw['wires'][n])
        A = dense(W, 0.02)
        if len(A) < 12:
            A = dense(W, length(W) / 12)
        base[n], line[n] = spline(A, int(np.clip(len(A) / 4, 6, 26)))
        for kk, (side, T) in raw['traces'][n].items():
            k = kk.split('/')[0]
            if k in keys and (n, kk) not in drop and (n, k) not in drop:
                seen.append((n, k, 1.0 if side == 'L' else -1.0, np.array(T)))
    centre = opt('CENTRE', {})
    if centre:
        parts = []
        for k, uv in centre.items():
            T = snap(photos[k].image(), uv, 'edge', 4.0)[2:-2]
            O, D = photos[k].ray(T)
            parts.append(O - D * (O[0] / D[:, 0])[:, None])
            seen.append(('CL', k, 1.0, T))
        A = np.vstack(parts)
        A = A[np.argsort(-A[:, 2])]
        z = np.linspace(A[0, 2], A[-1, 2], 70)
        base['CL'], line['CL'] = spline(np.stack([0 * z, np.interp(-z, -A[:, 2], A[:, 1]), z], 1), 12)
    line0 = {n: v.copy() for n, v in line.items()}

    # ---- where each unknown stands
    at, count = {}, 0
    for kind, items, size in (('c', keys, 8), ('l', others, 3), ('h', vehicles, 2), ('p', c.names, 3), ('q', c.plates, 6), ('w', line, 0)):
        for i in items:
            at[kind, i] = count
            count += size or line[i].size

    def build(jac=True):
        N, g, cost, rec = np.zeros((count, count)), np.zeros(count), 0.0, {}

        def add(blocks, r, robust=2.0):
            nonlocal cost
            r = np.asarray(r, float)
            w = 1 / np.sqrt(1 + (r / robust) ** 2) if robust else np.ones(len(r))
            cost += (2 * robust * robust * (np.sqrt(1 + (r / robust) ** 2) - 1)).sum() if robust else (r * r).sum()
            if not jac:
                return
            for o, j in blocks:
                g[o:o + j.shape[1]] += j.T @ (r * w)
                for o2, j2 in blocks:
                    N[o:o + j.shape[1], o2:o2 + j2.shape[1]] += (j * w[:, None]).T @ j2

        def by_camera(k, f, q0):
            """derivatives of f(camera, ride) by the photo's camera and its vehicle's ride"""
            q, l, J = cam[k], ride[of[k]], []
            for i in range(8):
                if i == 7 and k not in c.k1:
                    J.append(0 * q0)
                    continue
                d = np.zeros(8)
                d[i] = scale[k][i] * 1e-3
                J.append((f(q + d, l) - q0) / 1e-3)
            out = [(at['c', k], np.stack(J, -1))]
            if of[k] != ref:
                out.append((at['l', of[k]], np.stack([(f(q, l + np.eye(3)[i] * RIDE[i] * 1e-3) - q0) / 1e-3 for i in range(3)], -1)))
            return out

        for n, k, side, T in seen:
            B, M = base[n], np.array([side, 1, 1.0])
            A = B @ line[n]
            q, l = cam[k], ride[of[k]]
            uv = proj(q, l, A * M, c.size[k])
            e, over, nn = signed(uv, T, True)
            w = np.where(over, 0, np.sqrt(length(A) / 0.04 / len(A)) * mm[k] / sigma[k])
            rec[n, k, side] = (e * mm[k], over)
            if not jac:
                add([], e * w)
                continue
            blocks = [(o, np.einsum('ij,ijk->ik', nn, j) * w[:, None]) for o, j in by_camera(k, lambda q_, l_: proj(q_, l_, A * M, c.size[k]), uv)]
            G = np.stack([((proj(q, l, (A + np.eye(3)[j] * 2e-4) * M, c.size[k]) - uv) * nn).sum(1) / 2e-4 for j in range(3)], 1) * w[:, None]
            add(blocks + [(at['w', n], (B[:, :, None] * G[:, None, :]).reshape(len(A), -1))], e * w)
        for k in keys:
            q, l, v0 = cam[k], ride[of[k]], of[k]
            for n, (u, v, s0) in c.obs[k].items():
                b, side = n[:-2], np.array([-1.0 if n.endswith('_R') else 1.0, 1, 1])
                X, body = point[b].copy(), b not in c.wheels
                if not body:
                    X[0] = hub_x(v0)[0] + hub[v0][HUBS[b]] * hub_x(v0)[1]
                f = lambda q_, l_, X_=X: proj(q_, l_, X_ * side, c.size[k], body)
                uv = f(q, l)
                w = mm[k] / (max(4.0, trust.get(k, 0.0)) * s0 * max(1.0, mm[k] / 2))
                Jx = np.stack([(f(q, l, X + np.eye(3)[j] * 2e-4) - uv) / 2e-4 * w for j in range(3)], -1)
                blocks = [(o, j * w) for o, j in by_camera(k, f, uv)]
                if body:
                    blocks.append((at['p', b], Jx))
                else:                                                                # a hub's x belongs to the vehicle, the rest to the point
                    j, jh = Jx.copy(), np.zeros((2, 2))
                    j[:, 0] = 0
                    jh[:, HUBS[b]] = Jx[:, 0] * hub_x(v0)[1]
                    blocks += [(at['p', b], j), (at['h', v0], jh)]
                add(blocks, (uv - [u, v]) * w)
        for k, (n, corners) in c.plate.items():
            X = plate_corners(c.plate_at[n], c.plate_size(n), plate[n])
            q, l, w = cam[k], ride[of[k]], mm[k] / 1.5
            f = lambda q_, l_, X_=X: proj(q_, l_, X_, c.size[k]).ravel()
            uv = f(q, l)
            blocks = [(o, j * w) for o, j in by_camera(k, f, uv)]
            jq = []
            for i in range(6):
                d = plate[n].copy()
                d[i] += 1e-3
                jq.append((f(q, l, plate_corners(c.plate_at[n], c.plate_size(n), d)) - uv) / 1e-3 * w)
            add(blocks + [(at['q', n], np.stack(jq, -1))], (uv - np.array(corners, float).ravel()) * w)

        # ---- priors
        for k in keys:
            q, f0 = cam[k], c.f0[k]
            j = np.zeros((3, 8))
            j[0, 5], j[1, 6], j[2, 7] = SCALE[5] / 0.03, SCALE[6] / f0[1], scale[k][7] / k1sd[k]
            add([(at['c', k], j)], [q[5] / 0.03, (q[6] - f0[0]) / f0[1], q[7] / k1sd[k]], 0)
        for k, (y, sd) in opt('CAMY', {}).items():
            j = np.zeros((1, 8))
            j[0, 1] = SCALE[1] / sd
            add([(at['c', k], j)], [(cam[k][1] - y) / sd], 0)
        for v in others:
            w = np.array([1, 1, RIDE[2] / roll.get(v, 0.0005)])
            add([(at['l', v], np.diag(w))], ride[v] / RIDE * w, 0)
        for v in vehicles:
            add([(at['h', v], np.eye(2))], hub[v], 0)
        for n in c.names:
            sd = np.array(c.guess[n][1])
            add([(at['p', n], np.diag(0.7 / sd))], (point[n] - c.guess[n][0]) / sd * 0.7, 0)
        for n in c.plates:
            add([(at['q', n], np.eye(6) * 0.7)], plate[n] * 0.7, 0)
        for n, C in line.items():
            K, d = len(C), C - line0[n]
            D2 = np.zeros((K - 2, K))
            for i in range(K - 2):
                D2[i, i:i + 3] = [1, -2, 1]
            add([(at['w', n], np.kron(D2, np.eye(3)) / 0.006)], ((D2 @ d) / 0.006).ravel(), 0)
            t, j = tangents(line0[n]), np.zeros((K, 3 * K))
            for i in range(K):
                j[i, 3 * i:3 * i + 3] = t[i] / 0.02
            add([(at['w', n], j)], (d * t).sum(1) / 0.02, 0)
            add([(at['w', n], np.eye(3 * K) / 0.12)], d.ravel() / 0.12, 0)
            if n == 'CL':
                j = np.zeros((K, 3 * K))
                j[np.arange(K), 3 * np.arange(K)] = 1 / 1e-4
                add([(at['w', n], j)], C[:, 0] / 1e-4, 0)
            for axis, where, value, sd in fix.get(n, []):
                A = base[n] @ C
                i = int(np.argmax(A[:, axis])) if where == 'max' else int(round(where * (len(A) - 1)))
                j = np.zeros((1, 3 * K))
                j[0, axis::3] = base[n][i] / sd
                add([(at['w', n], j)], [(A[i, axis] - value) / sd], 0)
        return N, g, cost, rec

    state = (cam, ride, hub, point, plate, line)

    def step(d):
        for k in keys:
            cam[k] = cam[k] + d[at['c', k]:at['c', k] + 8] * scale[k] * np.r_[np.ones(7), 1.0 if k in c.k1 else 0.0]
        for v in others:
            ride[v] = ride[v] + d[at['l', v]:at['l', v] + 3] * RIDE
        for kind, group, size in (('h', hub, 2), ('p', point, 3), ('q', plate, 6)):
            for n in group:
                group[n] = group[n] + d[at[kind, n]:at[kind, n] + size]
        for n in line:
            line[n] = line[n] + d[at['w', n]:at['w', n] + line[n].size].reshape(-1, 3)

    t0, lam = time.time(), 1e-3
    N, g, c0, rec = build()
    before = c0
    for it in range(rounds):
        keep = [{k: v.copy() for k, v in group.items()} for group in state]
        step(-np.linalg.solve(N + lam * np.diag(np.diag(N)) + 1e-9 * np.eye(count), g))
        c1 = build(False)[2]
        if c1 >= c0:
            for group, old in zip(state, keep):
                group.update(old)
            lam *= 8
            if lam > 1e6:
                break
            continue
        gain, lam = c0 - c1, max(lam * 0.3, 1e-8)
        N, g, c0, rec = build()
        if gain < 2e-4 * c0:
            break
    say(f'joint: cost {before:.0f} -> {c0:.0f} after {it + 1} rounds, {time.time() - t0:.0f} s, {count} unknowns')
    rms = {}
    for (n, k, _), (e, over) in rec.items():
        if (~over).any():
            rms.setdefault(n, []).append((k, float(np.sqrt((e[~over] ** 2).mean())), float(np.abs(e[~over]).max()), int((~over).sum())))
    for k in keys:
        far = ' '.join(f'{n}:{r:.1f}' for n, rows in rms.items() for kk, r, _, count_ in rows if kk == k and count_ > 2 and r > 4)
        say(f'{k} eye {np.round(cam[k][:3], 2).tolist()} f {cam[k][6]:.0f} (prior {c.f0[k][0]:.0f} ± {c.f0[k][1]:.0f}) k1 {cam[k][7]:.3f} ride {np.round(ride[of[k]], 4).tolist()} | lines over 4 mm: {far or "none"}')
    say('hubs x', {v: [round(float(hub_x(v)[0] + h * hub_x(v)[1]), 3) for h in q] for v, q in hub.items()})
    s.save('cams', dict(cams={k: [*map(float, cam[k][:7]), c.size[k]] for k in keys}, k1={k: float(cam[k][7]) for k in keys}, ride={k: list(map(float, ride[of[k]])) for k in keys}))
    s.save('pts', {n: list(map(float, p)) for n, p in point.items()})
    wires = raw['wires']
    wires.update({n: (base[n] @ line[n]).tolist() for n in line})
    s.save('wires', wires)
    if not quiet:
        for n in line:
            A = base[n] @ line[n]
            say(f'{n:5s} {length(A):.2f} m', ' '.join(f'{k}:{r:.1f}/{w:.0f}' for k, r, w, _ in rms.get(n, [])), '|', ' '.join('(%.3f,%.3f,%.3f)' % tuple(A[i]) for i in np.linspace(0, len(A) - 1, 5).astype(int)))
    return dict(cost=c0, rms=rms, cams=cam, lines={n: base[n] @ line[n] for n in line}, points=point)


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('rounds', nargs='?', type=int, default=6)
    a.add_argument('--quiet', action='store_true')
    a = a.parse_args()
    solve(Subject(a.id), a.rounds, a.quiet)

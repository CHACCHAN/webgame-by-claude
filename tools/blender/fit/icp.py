"""
icp.py <id> [rounds]: only for a set that will not come together in joint.py: the cameras are moved until the solved lines
lie on their traces (all lines of a photo at once; hubs, the plates' size and the last solution hold it), then curv.py
solves the lines anew; twice by default. Afterwards joint.py again.
"""
import sys

from subject import Subject
import numpy as np
from scipy.optimize import least_squares

import camera
import curv
from ba import Clicks
from geom import dense, signed


def run(s, rounds=2, model=None, say=print):
    c = Clicks(s)
    skip = getattr(s.clicks, 'SKIP', set())
    plate_z = getattr(s.clicks, 'PLATEZ', {})
    for rnd in range(rounds):
        raw, photos = s.solved('cams', committed=False), camera.load(s)
        lines = {n: np.array(v) for n, v in s.solved('wires', committed=False).items()}
        traces, pts = s.solved('traces', committed=False), s.solved('pts', committed=False)
        for vehicle in sorted(set(c.vehicle.values())):                              # the photos of one vehicle share its ride
            keys, ref = [k for k in photos if c.vehicle[k] == vehicle], vehicle == c.ref
            items = []
            for k in keys:
                p = photos[k]
                for n, rows in traces.items():
                    if n not in lines or n in skip:
                        continue
                    for kk, (side, T) in rows.items():
                        if kk.split('/')[0] != k:
                            continue
                        A, T = dense(lines[n], 0.03) * np.array([1 if side == 'L' else -1, 1, 1.0]), np.array(T)
                        e, over = signed(p.project(A), T)
                        ok = ~over & (np.abs(e) * p.mm() < 40)
                        if ok.sum() > 3:
                            items.append((k, A[ok], T, p.mm(), 1 / np.sqrt(ok.sum())))
            x0 = np.concatenate([[*photos[k].entry()[:7], photos[k].k1 * 20] for k in keys] + [photos[keys[0]].ride[:2]])
            scale = np.concatenate([[0.1, 0.03, 0.1, 0.01, 0.01, 0.005, photos[k].f * 0.01, 0.2] for k in keys] + [[0.004, 0.0015]])

            def put(x):
                for i, k in enumerate(keys):
                    q = x[8 * i:8 * i + 8]
                    photos[k].aim(q[:7])
                    photos[k].k1 = q[7] / 20 if k in c.k1 else 0.0
                    photos[k].set_ride([0.0, 0.0] if ref else x[-2:])

            def res(d):
                put(x0 + d * scale)
                r = []
                for k, A, T, mm, w in items:
                    e, over = signed(photos[k].project(A), T)
                    r.append(np.where(over, 0, e) * mm * w)
                for k in keys:
                    p = photos[k]
                    for n in ('HF_L', 'HF_R', 'HR_L', 'HR_R'):                        # firm across the axle's direction, loose along it
                        if n in c.obs[k]:
                            P = np.array(pts[n[:-2]]) * np.array([1 if n[-1] == 'L' else -1, 1, 1.0])
                            u0, v0, s0 = c.obs[k][n]
                            a = p.project(np.array([P - [0.03, 0, 0], P + [0.03, 0, 0]]), body=False)
                            t, q = (a[1] - a[0]) / np.linalg.norm(a[1] - a[0]), a.mean(0) - [u0, v0]
                            r.append(np.array([(q[1] * t[0] - q[0] * t[1]) * p.mm() / 4 / s0, (q @ t) * p.mm() / 40 / s0]))
                    if k in c.plate:
                        n = c.plate[k][0]
                        O, D = p.ray(np.array(c.plate[k][1], float))
                        X = O + D * ((plate_z.get(n, c.plate_at[n][1]) - O[2]) / D[:, 2])[:, None]
                        width = c.plate_size(n)[0]
                        r.append(np.array([np.linalg.norm(X[0] - X[1]) - width, np.linalg.norm(X[3] - X[2]) - width]) / 0.003)
                return np.concatenate(r + [d * 0.35])

            before = (res(np.zeros(len(x0))) ** 2).sum() / 2
            o = least_squares(res, np.zeros(len(x0)), loss='soft_l1', f_scale=1.5, max_nfev=25)
            put(x0 + o.x * scale)
            say(rnd, vehicle, keys, f'cost {before:.1f} -> {o.cost:.1f}')
            for k in keys:
                raw['cams'][k], raw['k1'][k], raw['ride'][k] = photos[k].entry(), float(photos[k].k1), list(photos[k].ride)
        s.save('cams', raw)
        curv.run(s, model=model, say=say if rnd == rounds - 1 else lambda *a: None)


if __name__ == '__main__':
    if len(sys.argv) < 2 or sys.argv[1] in ('-h', '--help'):
        sys.exit(__doc__)
    run(Subject(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else 2)

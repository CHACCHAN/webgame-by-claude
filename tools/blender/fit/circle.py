"""
circle.py <id> <photo> u,v,ru[,rv] [--search 14] [--edge light|dark]: the ellipse of a round thing in a photograph (a rim, a wheel's
hub cap, a lamp, a road wheel), in the pixels of SIZE: its middle is a hub for clicks.py, its axes say how the wheel stands.

u,v and the half widths across and up: roughly, ±10 px (photos.py tile); one half width for a thing seen square on.
First an upright ellipse whose rim has the strongest step all round, then a free one through the edge's own places, without
those that do not fit (a spoke, a valve, the caliper). A good one uses over 600 of 720 places with a scatter under 1 px.
--edge light: only a rim lighter inside than outside (alloy against the tyre); dark: the other way.
Seen at an angle the ellipse's middle is not quite the hub: a rim at 45° is off by 1.3 mm from 18 m, by 5 mm from 5 m; and
the rim stands some centimetres outside the wheel's middle plane: HUBX / WX in clicks.py leave the hub that freedom.
"""
import argparse

from subject import Subject
import cv2
import numpy as np
from scipy.optimize import minimize


def upright(g, cu, cv_, r, search=14.0, edge=None, flat=1.0):
    """(step in grey levels, ±1 lighter inside, (u, v, ru, rv)), the strongest first"""
    a = np.radians(np.arange(360))
    at = lambda x, y: cv2.remap(g, x.astype(np.float32).reshape(1, -1), y.astype(np.float32).reshape(1, -1), cv2.INTER_LINEAR)[0]

    def score(p, sign):
        x, y, rx, ry = p
        inner, outer = at(x + (rx - 2) * np.cos(a), y + (ry - 2) * np.sin(a)), at(x + (rx + 2) * np.cos(a), y + (ry + 2) * np.sin(a))
        return -np.median(np.sort((inner - outer) * sign)[60:])                      # a sixth of the way round may be hidden

    out = []
    for sign in {'light': (1,), 'dark': (-1,)}.get(edge, (1, -1)):
        starts = [(cu + dx, cv_ + dy, q, q * flat) for q in np.arange(r - search, r + search + .1, 2) for dx in np.arange(-search / 2, search / 2 + .1, 3) for dy in np.arange(-search / 2, search / 2 + .1, 3)]
        m = minimize(score, min(starts, key=lambda p: score(p, sign)), args=(sign,), method='Nelder-Mead', options=dict(xatol=.02, fatol=.001, maxiter=600))
        out.append((-m.fun, sign, m.x))
    return sorted(out, key=lambda o: -o[0])


def free(g, start, sign, rounds=4, lo=.93, hi=1.07):
    """(middle, half axes, angle, places used, their scatter px) of a turned ellipse, from (u, v, ru, rv)"""
    c, ax, turn = np.array(start[:2], float), np.array(start[2:], float), 0.0
    a = np.linspace(0, 2 * np.pi, 720, endpoint=False)
    for _ in range(rounds):
        s = np.linspace(lo, hi, 400)
        co, si = np.cos(turn), np.sin(turn)
        ex, ey = ax[0] * np.cos(a), ax[1] * np.sin(a)
        d = np.stack([co * ex - si * ey, si * ex + co * ey], 1)
        X = c + d[:, None] * s[None, :, None]
        D = -sign * np.gradient(cv2.remap(g, X[..., 0].astype(np.float32), X[..., 1].astype(np.float32), cv2.INTER_CUBIC), axis=1)
        j = np.clip(D.argmax(1), 1, 398)
        ok = D.max(1) > np.median(D.max(1)) * .6
        y0, y1, y2 = (D[np.arange(720), j + k] for k in (-1, 0, 1))
        bend = y0 - 2 * y1 + y2
        sub = np.clip(np.where(np.abs(bend) > 1e-9, .5 * (y0 - y2) / np.where(np.abs(bend) > 1e-9, bend, 1), 0), -1, 1)
        P = c + d * (lo + (j + sub) / 399 * (hi - lo))[:, None]
        for _ in range(6):                                                           # a conic through the places, without what does not fit
            mid, size = P[ok].mean(0), ax.max()
            terms = lambda q: np.stack([q[:, 0] ** 2, q[:, 0] * q[:, 1], q[:, 1] ** 2, q[:, 0], q[:, 1]], 1)
            w = np.linalg.lstsq(terms((P[ok] - mid) / size), np.ones(ok.sum()), rcond=None)[0]
            res = (terms((P - mid) / size) @ w - 1) / 2 * size
            ok = np.abs(res) < max(2.5 * 1.48 * np.median(np.abs(res[ok])), .4)
        M, b = np.array([[w[0], w[1] / 2], [w[1] / 2, w[2]]]), w[3:]
        k = -.5 * np.linalg.solve(M, b)
        ev, U = np.linalg.eigh(M / (1 + k @ M @ k))
        c, ax, turn, lo, hi = k * size + mid, size / np.sqrt(ev), np.arctan2(U[1, 0], U[0, 0]), .985, 1.015
    return c, ax, turn, int(ok.sum()), float(np.std(res[ok]))


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('photo')
    a.add_argument('at')
    a.add_argument('--search', type=float, default=14)
    a.add_argument('--edge', choices=('light', 'dark'))
    a = a.parse_args()
    s = Subject(a.id)
    im, size = cv2.imread(str(s.photo(a.photo))), s.option('SIZE', {}).get(a.photo)
    if size and im.shape[1] != size[0]:
        im = cv2.resize(im, tuple(size), interpolation=cv2.INTER_AREA)
    g = cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 1.2)
    u, v, ru, *rv = map(float, a.at.split(','))
    for step, sign, p in upright(g, u, v, ru, a.search, a.edge, rv[0] / ru if rv else 1.0):
        c, ax, turn, n, sd = free(g, p, sign)
        print(f"{'lighter' if sign > 0 else 'darker '} inside, step {step:5.1f}: upright ({p[0]:.1f}, {p[1]:.1f}) radii {p[2]:.1f} {p[3]:.1f} | free ({c[0]:.2f}, {c[1]:.2f}) half axes {max(ax):.2f} {min(ax):.2f} turned {np.degrees(turn):.0f}°, {n} of 720 places, scatter {sd:.2f} px")

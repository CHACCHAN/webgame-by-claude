"""Lines in pictures and in space: even steps, smooth lines, distances, moving a drawn line onto the line in the picture, rays against triangles."""
import cv2
import numpy as np
from numba import njit
from scipy.interpolate import BSpline, CubicSpline


def length(P):
    return float(np.linalg.norm(np.diff(np.asarray(P, float), axis=0), axis=1).sum())


def _run(P):
    return np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]


def dense(P, step):
    """the polyline in even steps"""
    P = np.asarray(P, float)
    L = _run(P)
    u = np.linspace(0, L[-1], max(2, int(round(L[-1] / step)) + 1))
    return np.stack([np.interp(u, L, P[:, j]) for j in range(P.shape[1])], -1)


def smooth(P, step):
    """a smooth line through the points (a cubic over their distance), in even steps"""
    P = np.asarray(P, float)
    if len(P) < 3:
        return dense(P, step)
    L = _run(P)
    return CubicSpline(L, P)(np.linspace(0, L[-1], max(2, int(round(L[-1] / step)) + 1)))


def tangents(P):
    t = np.gradient(P, axis=0)
    return t / np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)


def spline(A, K):
    """(basis, coefficients) of the cubic with K coefficients nearest to the points A"""
    knots = np.r_[[0] * 4, np.linspace(0, 1, K - 2)[1:-1], [1] * 4]
    B = BSpline.design_matrix(np.linspace(0, 1, len(A)), knots, 3).toarray()
    return B, np.linalg.solve(B.T @ B + 1e-6 * np.eye(K), B.T @ A)


def snap(im, line, kind, w, step=4.0):
    """
    A clicked line moved onto the line in the picture, at most `w` pixels to either side: the cheapest way through the
    strip beside it. kind: 'gap' a dark line, 'lite' a bright one, 'edge' the strongest step ('edge+' / 'edge-': only
    one that grows brighter / darker to the right of the drawing direction as the picture is seen), 'raw' as clicked.
    """
    Q = smooth(line, step)
    if kind[:3] == 'raw':
        return Q
    t = tangents(Q)
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    ds = 0.5
    s = np.arange(-w, w + 1e-6, ds)
    X = Q[:, None] + n[:, None] * s[None, :, None]
    o = cv2.remap(im.astype(np.float32), X[..., 0].astype(np.float32), X[..., 1].astype(np.float32), cv2.INTER_LINEAR).mean(2)
    o = cv2.GaussianBlur(o, (0, 0), sigmaX=1.2 / ds, sigmaY=1.5)
    if kind[:3] in ('gap', 'lit'):
        c = o - cv2.GaussianBlur(o, (0, 0), sigmaX=max(3.0, w * 0.45) / ds)
        c = c if kind[:3] == 'gap' else -c
    else:
        g = np.gradient(o, axis=1)
        c = -np.abs(g) if len(kind) < 5 else (-g if kind[4] == '+' else g)
    c = c / (np.abs(c).mean() + 1e-6) + 0.35 * (s / w) ** 2
    m, reach, stiff = len(s), 3, 0.5
    cost, back = c[0].copy(), []
    for a in range(1, len(Q)):
        cand = np.full((2 * reach + 1, m), 1e9)
        for q in range(-reach, reach + 1):
            if q >= 0:
                cand[q + reach, q:] = cost[:m - q] + stiff * abs(q)
            else:
                cand[q + reach, :q] = cost[-q:] + stiff * abs(q)
        b = cand.argmin(0)
        back.append(b - reach)
        cost = c[a] + cand[b, np.arange(m)]
    j = int(cost.argmin())
    path = [j]
    for b in back[::-1]:
        j = j - b[j]
        path.append(j)
    off = np.convolve(np.pad(s[np.array(path[::-1])], 2, 'edge'), np.ones(5) / 5, 'valid')
    return Q + n * off[:, None]


@njit(cache=True, fastmath=True)
def _segdist(P, L, out, over):
    n = L.shape[0]
    for i in range(P.shape[0]):
        best, beyond = 1e30, False
        for j in range(n - 1):
            ax, ay = L[j, 0], L[j, 1]
            ex, ey = L[j + 1, 0] - ax, L[j + 1, 1] - ay
            wx, wy = P[i, 0] - ax, P[i, 1] - ay
            t = (wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-12)
            q = (j == 0 and t < 0) or (j == n - 2 and t > 1)
            t = min(1.0, max(0.0, t))
            dx, dy = wx - ex * t, wy - ey * t
            d = dx * dx + dy * dy
            if d < best:
                best, beyond = d, q
        out[i], over[i] = best ** 0.5, beyond


def segdist(P, L):
    """distance of the points P (…, 2) from the polyline L, and whether the nearest place is past L's ends"""
    s = P.shape[:-1]
    Q = np.ascontiguousarray(P.reshape(-1, 2))
    o, v = np.empty(len(Q)), np.zeros(len(Q), np.bool_)
    _segdist(Q, np.ascontiguousarray(np.asarray(L, float)), o, v)
    return o.reshape(s), v.reshape(s)


def signed(P, L, normals=False):
    """the same with a sign (positive to one side of L); with `normals` also the direction in which it grows"""
    a, b = L[:-1], L[1:]
    e = b - a
    ee = np.maximum((e * e).sum(1), 1e-12)
    w = P[:, None] - a[None]
    t = (w * e[None]).sum(2) / ee
    d = w - e[None] * np.clip(t, 0, 1)[..., None]
    k = (d * d).sum(2).argmin(1)
    q = np.arange(len(P))
    dd, l = d[q, k], np.sqrt(ee[k])
    cr = (e[k, 0] * dd[:, 1] - e[k, 1] * dd[:, 0]) / l
    over = ((k == 0) & (t[q, k] < 0)) | ((k == len(a) - 1) & (t[q, k] > 1))
    v = np.where(over, cr, np.sign(cr) * np.linalg.norm(dd, axis=1))
    return (v, over, np.stack([-e[k, 1], e[k, 0]], 1) / l[:, None]) if normals else (v, over)


@njit(cache=True, fastmath=True)
def _cast(O, D, V, T, out, which, near):
    for i in range(D.shape[0]):
        best, at = 1e30, -1
        ox, oy, oz = O[i, 0], O[i, 1], O[i, 2]
        dx, dy, dz = D[i, 0], D[i, 1], D[i, 2]
        for k in range(T.shape[0]):
            a, b, c = T[k, 0], T[k, 1], T[k, 2]
            e1x, e1y, e1z = V[b, 0] - V[a, 0], V[b, 1] - V[a, 1], V[b, 2] - V[a, 2]
            e2x, e2y, e2z = V[c, 0] - V[a, 0], V[c, 1] - V[a, 1], V[c, 2] - V[a, 2]
            px, py, pz = dy * e2z - dz * e2y, dz * e2x - dx * e2z, dx * e2y - dy * e2x
            det = e1x * px + e1y * py + e1z * pz
            if abs(det) < 1e-14:
                continue
            inv = 1 / det
            tx, ty, tz = ox - V[a, 0], oy - V[a, 1], oz - V[a, 2]
            u = (tx * px + ty * py + tz * pz) * inv
            if u < -1e-4 or u > 1.0001:
                continue
            qx, qy, qz = ty * e1z - tz * e1y, tz * e1x - tx * e1z, tx * e1y - ty * e1x
            v = (dx * qx + dy * qy + dz * qz) * inv
            if v < -1e-4 or u + v > 1.0001:
                continue
            t = (e2x * qx + e2y * qy + e2z * qz) * inv
            if t > near and t < best:
                best, at = t, k
        out[i], which[i] = best, at


def cast(O, D, V, T, near=0.05):
    """distance to the first triangle each ray meets (nan: none), and its number"""
    D = np.ascontiguousarray(np.asarray(D, float))
    o, w = np.empty(len(D)), np.empty(len(D), np.int64)
    _cast(np.ascontiguousarray(np.broadcast_to(np.asarray(O, float), D.shape)), D, V, T, o, w, near)
    return np.where(o < 1e29, o, np.nan), w

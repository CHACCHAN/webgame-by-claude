"""
Those who sit in the town's vehicles, seen through a pane from two metres on: a head with a face's shape, hair, neck and shoulders, arms
at the wheel or in the lap. Clothes by the vehicle's dice (`PICKS`).
"""
import math

import numpy as np

import fleet_parts as X
import panelkit as pk
from fleet_kit import fine
from fleet_looks import PICKS


def head(v, c, yaw=0.0, nod=0.0, hair='hair', mask=False, long=False):
    """c: the middle of the head, between the ears"""
    n, m = X.n_(22, 12), X.n_(16, 9)
    a = np.linspace(0.02, math.pi - 0.02, m)                                 # from the crown down
    b = np.arange(n) * 2 * math.pi / n                                       # 0 = the face, round by the left ear
    A, B = np.meshgrid(a, b, indexing='ij')
    x, y, z = np.sin(A) * np.sin(B), np.cos(A), np.sin(A) * np.cos(B)
    face, low = np.clip(z, 0, 1), np.clip(-y, 0, 1)
    wide = 0.076 * (1 - 0.30 * low ** 1.6)
    P = np.stack([x * wide, y * np.where(y > 0, 0.112, 0.122), np.where(z > 0, z * (0.094 - 0.008 * face), z * 0.098)], -1)
    P[..., 2] += 0.010 * low * face                                          # the chin
    nose = np.exp(-(x / 0.16) ** 2 - ((y + 0.16) / 0.20) ** 2) * (z > 0)
    P[..., 2] += 0.020 * nose
    P[..., 2] -= 0.009 * np.exp(-((np.abs(x) - 0.42) / 0.20) ** 2 - ((y - 0.02) / 0.13) ** 2) * (z > 0)       # the eyes' hollows
    M = pk.rot((0, 1, 0), yaw) @ pk.rot((1, 0, 0), nod)
    put = lambda Q: Q @ M.T + np.asarray(c, float)
    T = pk.grid_tris(m, n, False, True)
    out = lambda Q, mat, **k: v.add(mat, X.facing_out(pk.facet(put(Q.reshape(-1, 3)), T, 70), put(np.zeros((1, 3)))[0]), **k)
    out(P, 'skin')
    # hair: over the crown and down the back, up to the brow before
    line = np.where(np.cos(B) > 0.35, 0.52, np.where(np.cos(B) > -0.1, 0.02 if not long else -0.6, -0.42 if not long else -0.95))
    k = np.clip((y - line) / 0.16, 0, 1)
    H = P * (1 + ((0.13 + 0.03 * np.sin(B * 5 + A * 7)) * k)[..., None]) - np.stack([x, y, z], -1) * 0.012 * (1 - k)[..., None]
    out(H, hair)
    for s in (1, -1):
        v.add('skin', X.ball(put(np.array([[s * 0.077, -0.005, -0.012]]))[0], 0.021, 8, (0.45, 1.35, 0.85)))
    if fine():
        # brows, eyes and a mouth: small dark patches lying on the face
        def patch(mat, u, h, wu, wh, off):
            q = np.array([(-1, -0.4), (-0.4, -1), (0.4, -1), (1, -0.4), (1, 0.4), (0.4, 1), (-0.4, 1), (-1, 0.4)], float) * [wu, wh] + [u, h]
            zz = np.sqrt(np.clip(1 - q[:, 0] ** 2 - q[:, 1] ** 2, 0.05, 1))
            lo = np.clip(-q[:, 1], 0, 1)
            Q = np.stack([q[:, 0] * 0.076 * (1 - 0.30 * lo ** 1.6), q[:, 1] * np.where(q[:, 1] > 0, 0.112, 0.122), zz * (0.094 - 0.008 * zz) + 0.010 * lo * zz + off], -1)
            t = np.array([(0, i, i + 1) for i in range(1, 7)])
            v.add(mat, X.facing_out(pk.facet(put(Q), t, 70), put(np.zeros((1, 3)))[0]))
        for s in (1, -1):
            patch('hair', s * 0.42, 0.20, 0.17, 0.030, 0.0045)
            patch('hair', s * 0.42, 0.03, 0.115, 0.030, -0.0065)
        if not mask:
            patch('lip', 0.0, -0.50, 0.20, 0.022, 0.0015)
    if mask:
        k = (y < 0.02) & (y > -0.86) & (z > 0.30)
        q = P + np.stack([x, y, z], -1) * 0.006
        t = T[k.ravel()[T].all(1)]
        if len(t):
            v.add('mask', X.facing_out(pk.facet(put(q.reshape(-1, 3)), t, 70), put(np.zeros((1, 3)))[0]))


def limb(v, mat, pts, r, joint=None, **k):
    P = np.asarray(pts, float)
    r = np.asarray(r, float)
    if joint is not None:
        # (an arm: out of the chest, over the shoulder's round and down)
        P = np.concatenate([[np.asarray(joint, float)], P])
        r = np.concatenate([[r[0] * 0.86], r])
        m = 9 if fine() else 5
        t = np.linspace(0, 3, m)
        i = np.clip(t.astype(int), 0, 2)
        f = (t - i)[:, None]
        E = np.concatenate([[2 * P[0] - P[1]], P, [2 * P[3] - P[2]]])
        a, b, c, d = E[i], E[i + 1], E[i + 2], E[i + 3]
        P, r = 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3), np.interp(t, np.arange(4), r)
    elif len(P) == 3 and fine():
        t = np.linspace(0, 1, 7)[:, None]
        Q = (1 - t) ** 2 * P[0] + 2 * t * (1 - t) * (2 * P[1] - 0.5 * (P[0] + P[2])) + t ** 2 * P[2]
        P, r = Q, np.interp(np.linspace(0, 1, 7), np.linspace(0, 1, 3), r)
    v.add(mat, pk.tube(P, r, X.n_(9, 5)), **k)


def trunk(v, hip, mat, lean=-14, wide=0.40, pick=0, tie=None, collared=False):
    """from the hips to the shoulders, sitting"""
    a = math.radians(lean)
    up = np.array([0, math.cos(a), math.sin(a)])
    ahead = np.array([0, -math.sin(a), math.cos(a)])
    n = X.n_(16, 9)
    b = np.arange(n) * 2 * math.pi / n
    rows = []
    for h, w, d in ((0.0, 0.92, 0.120), (0.12, 0.84, 0.118), (0.25, 0.87, 0.121), (0.35, 0.92, 0.116), (0.415, 0.90, 0.104), (0.46, 0.76, 0.088), (0.50, 0.53, 0.073), (0.53, 0.34, 0.060), (0.56, 0.26, 0.052)):
        c = np.asarray(hip, float) + up * h
        s = lambda t, e: np.sign(t) * np.abs(t) ** e
        rows.append(np.array([c + np.array([1.0, 0, 0]) * s(math.cos(t), 0.8) * w * wide / 2 + ahead * s(math.sin(t), 0.9) * d for t in b]))
    part = X.facing_out(pk.loft(np.array(rows), True, (True, True), 70), np.asarray(hip, float) + up * 0.25)
    v.add(mat, part, pick=pick)
    neck = np.asarray(hip, float) + up * 0.55
    v.add('skin', pk.tube(np.array([neck - up * 0.03, neck + up * 0.075 + ahead * 0.012]), [0.054, 0.050], X.n_(10, 6)))
    if collared:
        collar(v, neck - up * 0.015 + ahead * 0.066, up, ahead)
    if tie:
        v.add(tie, pk.sweep(np.array([neck + ahead * 0.062 - up * 0.02, neck + ahead * 0.118 - up * 0.14, neck + ahead * 0.126 - up * 0.36]), (1, 0, 0), [(-0.006, -0.020), (0.006, -0.020), (0.006, 0.020), (-0.006, 0.020)]))
    return neck + up * 0.165 + ahead * 0.030, up, ahead


def collar(v, at, up, ahead, mat='cloth0', deep=0.13):
    """the shirt in the V of a jacket; at: the pit of the neck, on the skin"""
    if not fine():
        return
    side = np.cross(up, ahead)
    q = lambda x, h, z: at + side * x + up * h + ahead * z
    P = np.array([q(-0.046, 0.012, -0.022), q(-0.020, 0.006, 0.0), q(0.020, 0.006, 0.0), q(0.046, 0.012, -0.022), q(-0.030, -deep * 0.45, deep * 0.24), q(0.030, -deep * 0.45, deep * 0.24), q(0.0, -deep, deep * 0.42)])
    T = np.array([(0, 4, 1), (1, 4, 5), (1, 5, 2), (2, 5, 3), (4, 6, 5)])
    v.add(mat, X.facing_out(pk.facet(P, T, 70), at - ahead * 0.3))


def driver(v, hip, wheel, mat='cloth0', pick='dress', gloves=False, tie=None, hair='hair', mask=False, lean=-15, yaw=0.0):
    hip = np.asarray(hip, float) + [0, 0.0, -0.10]
    c, up, ahead = trunk(v, hip, mat, lean, pick=X.PICKS[pick] if pick else 0, tie=tie, collared=True)
    head(v, c, yaw, 2, hair, mask)
    w = np.asarray(wheel, float)
    p = X.PICKS[pick] if pick else 0
    for s in (1, -1):
        sh = hip + up * 0.420 + np.array([s * 0.172, 0, 0])
        hand = w + np.array([s * 0.165, 0.055, -0.035])
        mid = 0.5 * (sh + hand) + np.array([s * 0.055, -0.115, 0.0])
        limb(v, mat, [sh, mid, hand + (mid - hand) * 0.16], [0.058, 0.050, 0.036], joint=hip + up * 0.435 + np.array([s * 0.085, 0, 0]), pick=p)
        v.add('glove' if gloves else 'skin', X.ball(hand, 0.043, X.n_(10, 6), (0.8, 1.15, 0.8)))
        knee = hip + np.array([s * 0.10, 0.10, 0.42])
        limb(v, 'cloth1', [hip + [s * 0.09, 0.02, 0.05], knee, knee + [0, -0.36, 0.17]], [0.080, 0.066, 0.050])


def passenger(v, hip, pick='dress2', mat='cloth0', yaw=0.0, hair='hair', long=False, nod=6, mask=False):
    hip = np.asarray(hip, float) + [0, 0, -0.10]
    p = X.PICKS[pick]
    c, up, ahead = trunk(v, hip, mat, -12, wide=0.37 if long else 0.40, pick=p, collared=not long)
    head(v, c, yaw, nod, hair, mask, long)
    for s in (1, -1):
        sh = hip + up * 0.420 + np.array([s * (0.152 if long else 0.166), 0, 0])
        hand = hip + np.array([s * 0.07, 0.16, 0.26])
        limb(v, mat, [sh, 0.5 * (sh + hand) + [s * 0.055, -0.09, -0.05], hand], [0.055, 0.047, 0.034], joint=hip + up * 0.435 + np.array([s * 0.08, 0, 0]), pick=p)
        v.add('skin', X.ball(hand, 0.040, X.n_(8, 5)))
        knee = hip + np.array([s * 0.095, 0.10, 0.42])
        limb(v, 'cloth1', [hip + [s * 0.09, 0.02, 0.05], knee, knee + [0, -0.38, 0.06]], [0.078, 0.064, 0.048])


def standing(v, at, yaw, mat, pick='dress3', long=False, strap=None, hair='hair', tall=1.66):
    """one who stands in a bus, a hand on a strap; at: between the feet"""
    k, (x0, y0, z0) = tall / 1.70, at
    M = pk.rot((0, 1, 0), yaw)
    put = lambda q: np.asarray(q, float) @ M.T * k + [x0, y0, z0]
    p = X.PICKS[pick]
    n = X.n_(16, 9)
    b = np.arange(n) * 2 * math.pi / n
    slim = 0.9 if long else 1.0
    rows = [put(np.stack([np.sign(np.cos(b)) * np.abs(np.cos(b)) ** 0.85 * w * slim, np.full(n, h), np.sin(b) * d], 1)) for h, w, d in ((0.80, 0.168, 0.112), (0.98, 0.148, 0.102), (1.12, 0.154, 0.108), (1.25, 0.170, 0.113), (1.33, 0.170, 0.105), (1.385, 0.148, 0.090), (1.425, 0.106, 0.074), (1.458, 0.068, 0.060), (1.485, 0.054, 0.053))]
    v.add(mat, X.facing_out(pk.loft(np.array(rows), True, (True, True), 70), put([[0, 1.1, 0]])[0]), pick=p)
    v.add('skin', pk.tube(put([[0, 1.45, -0.004], [0, 1.545, 0.014]]), [0.054, 0.050], X.n_(10, 6)))
    if not long:
        collar(v, put([[0, 1.468, 0.066]])[0], M @ np.array([0, 1.0, 0]), M @ np.array([0, 0, 1.0]))
    head(v, put([[0, 1.605, 0.028]])[0], yaw, 10, hair, False, long)
    for s in (1, -1):
        limb(v, 'cloth1', put([[s * 0.085, 0.86, 0], [s * 0.090, 0.46, 0.02], [s * 0.095, 0.06, -0.01]]), [0.082, 0.062, 0.046])
        X.box(v, 'cabin', put([[s * 0.095, 0.035, 0.05]])[0], (0.09, 0.07, 0.25), 0.02, turn=M)
        sh = put([[s * 0.166 * slim, 1.335, 0]])[0]
        hand = np.asarray(strap, float) if strap is not None and s > 0 else put([[s * 0.205, 0.76, 0.05]])[0]
        elbow = 0.5 * (sh + hand) + M @ (np.array([s * 0.075, -0.03, 0.06]) if strap is not None and s > 0 else np.array([s * 0.035, 0.0, -0.035]))
        limb(v, mat, [sh, elbow, hand], [0.054, 0.046, 0.033], joint=put([[s * 0.08, 1.36, 0]])[0], pick=p)
        v.add('skin', X.ball(hand, 0.040, X.n_(8, 5)))

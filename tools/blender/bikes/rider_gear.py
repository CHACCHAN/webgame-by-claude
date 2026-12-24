"""
What the rider wears besides the leathers (numpy only): helmet, gloves whose fingers close round the grips with one on the
lever, boots, the armour's outer shells and the knee sliders; signed distances meshed by cast.py. `gear(soup, fig, bar)` adds
all of it, `covered(fig, bar)` tells which places of the suit lie under it.

The helmet is told in its own frame: x across (+ = left), y up, z ahead; its paint is a picture over `helmet_uv`.
"""
import math

import numpy as np

import cast as c
import panelkit as pk
import surfkit as sk
from rider_form import SPINE, _pchip, ramp, unit, v3

X, Y, Z = np.eye(3)


def subset(p, keep):
    P, N, T = p
    T = T[keep]
    u, inv = np.unique(T, return_inverse=True)
    return P[u], N[u], inv.reshape(-1, 3)


def shared(soup, p, looks, group, both=True):
    """one skin in several materials: looks = [(material, test(P, N) of the triangles' middles)…], the last one takes the rest"""
    P, N, T = p
    m, n = P[T].mean(1), unit(N[T].mean(1))
    left = np.ones(len(T), bool)
    for mat, test in looks:
        k = left & (test(m, n) if test is not None else True)
        left &= ~k
        if k.any():
            soup.add(mat, subset(p, k), node='rider', group=group, both=both)


# ---------------------------------------------------------------------------------------------------- helmet

_LOW = np.array([(-0.140, 0.092, 0.130, 0.088, 2.3), (-0.118, 0.103, 0.153, 0.104, 2.35), (-0.085, 0.114, 0.162, 0.126, 2.3), (-0.050, 0.1225, 0.163, 0.147, 2.2), (-0.015, 0.1270, 0.159, 0.162, 2.1), (0.020, 0.1285, 0.153, 0.168, 2.05), (0.030, 0.1283, 0.151, 0.168, 2.05)])
VISOR = dict(top=((0.0, 0.056), (0.7, 0.054), (1.2, 0.045), (1.50, 0.030), (1.62, 0.014)), low=((0.0, -0.040), (0.5, -0.040), (0.9, -0.030), (1.25, -0.016), (1.50, -0.006), (1.62, 0.006)))


def shell(q):
    """the helmet's outer skin"""
    x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
    yy = np.clip(y, _LOW[0, 0], 0.020)
    w, f, b, e = (_pchip(_LOW[:, 0], _LOW[:, k], yy) for k in (1, 2, 3, 4))
    d = np.where(z > 0, f, b)
    up = np.maximum(y - 0.020, 0) / 0.114
    k = np.sqrt((x / w) ** 2 + (z / d) ** 2 + 1e-9)
    e_ = np.where(y > 0.02, 2.0 + 0.05 * np.clip(1 - up, 0, 1), e)
    r = ((x / w) ** e_ + (np.abs(z) / d) ** e_ + 1e-12) ** (1 / e_)
    flat = np.sqrt(x * x + z * z + 1e-9) / np.maximum(k, 1e-6)
    s = np.sqrt(r * r + up * up)
    return (s - 1) * np.minimum(flat, 0.115)


def skin_at(f, bearing, y, far=0.30):
    """places of the helmet's skin by bearing (0 = ahead, + = left) and height"""
    D = np.stack([np.sin(bearing), 0 * y, np.cos(bearing)], -1).reshape(-1, 3)
    O = np.stack([0 * y, y, 0 * y], -1).reshape(-1, 3)
    a, b = np.zeros(len(D)), np.full(len(D), far)
    for _ in range(26):
        m = (a + b) / 2
        g = f(O + D * m[:, None])
        a, b = np.where(g < 0, m, a), np.where(g < 0, b, m)
    return O + D * ((a + b) / 2)[:, None]


def grad(f, P, h=4e-4):
    e = np.eye(3) * h
    return unit(np.stack([f(P + e[k]) - f(P - e[k]) for k in range(3)], -1))


def helmet_body(q):
    x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
    d = shell(q)
    # the lower edge: lowest at the chin and the nape, higher at the shoulders; rolled in
    edge = -0.128 + 0.018 * np.exp(-((z - 0.015) / 0.060) ** 2)
    d = c.smax(d, edge - y, 0.012)
    b = np.arctan2(x, z)
    # the eyeport: the shell steps back where the visor lies in it
    top, low = np.interp(b, *zip(*VISOR['top'])), np.interp(b, *zip(*VISOR['low']))
    port = np.maximum(np.maximum(y - top, low - y), (b - 1.62) * 0.13)
    d = np.maximum(d, -np.maximum(port - 0.0024, -(shell(q) + 0.0045)))
    # brow vents, chin vent, a step round the crown's back
    for cx, cy, w_, h_ in ((0.036, 0.083, 0.016, 0.0052), (0.0, -0.086, 0.034, 0.0085), (0.078, -0.082, 0.013, 0.0060)):
        if cy > 0:
            s = np.maximum(np.abs(x - cx) - w_, np.abs(y - cy - 0.12 * (x - cx)) - h_)
        else:
            s = np.hypot(np.maximum(np.abs(x - cx) - w_ + 0.006, 0), np.maximum(np.abs(y - cy) - h_ + 0.004, 0)) - 0.005
        s = np.where(z > 0.03, s, 1.0)
        d = c.smax(d, -np.maximum(s, -(shell(q) + 0.0070)), 0.0015)
        d = c.smin(d, np.maximum(shell(q) - 0.0035, np.maximum(-s - 0.0, s - 0.0045)), 0.004) if cy > 0 else d
    # the spoiler over the nape and the air's ways out beside it
    a, h = -z, y
    fin = c.block(np.stack([x, (h - 0.050) - 0.42 * (0.150 - a), a - 0.160], 1), (0, 0, 0), (0.150, 0.0140, 0.066), 0.0055)
    fin = np.maximum(fin, -(a - 0.09))
    d = c.smin(d, fin, 0.020)
    out = c.block(np.stack([x - 0.043, h - 0.022, a - 0.160], 1), (0, 0, 0), (0.030, 0.0110, 0.030), 0.004)
    d = c.smax(d, -out, 0.002)
    # the visor's hinge covers
    hub = c.smax(np.hypot(y - 0.010, z - 0.006) - 0.030, x - 0.1330, 0.004)
    d = c.smin(d, np.maximum(hub, 0.095 - x), 0.0025)
    return d


def helmet_uv(q):
    """the crown's pole in the middle of the picture's left edge: both halves of the helmet read the same half disc"""
    r = np.linalg.norm(q, axis=1)
    t = np.arccos(np.clip(q[:, 1] / np.maximum(r, 1e-9), -1, 1)) / 2.42
    b = np.arctan2(np.abs(q[:, 0]), q[:, 2])
    return np.stack([np.clip(t * np.sin(b), 0, 1) * 0.985 + 0.0075, 0.5 + 0.4925 * t * np.cos(b)], 1)


def helmet_picture(base, light, dark, text=None, n=512):
    """white with a sweep of the second colour from the brow over the sides to the nape: ours, no maker's"""
    rgb = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    U, V = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(2 * n) + 0.5) / (2 * n))
    px, py = np.clip((U - 0.0075) / 0.985, 0, 1), (V - 0.5) / 0.4925
    t, b = np.hypot(px, py) * 2.42, np.arctan2(px, py)                          # from the crown down, bearing
    D = np.stack([np.sin(t) * np.sin(b), np.cos(t), np.sin(t) * np.cos(b)], -1).reshape(-1, 3)
    r = np.linspace(0.05, 0.22, 60)
    lo, hi = np.full(len(D), 0.05), np.full(len(D), 0.24)
    for _ in range(18):
        m = (lo + hi) / 2
        g = shell(D * m[:, None])
        lo, hi = np.where(g < 0, m, lo), np.where(g < 0, hi, m)
    q = D * ((lo + hi) / 2)[:, None]
    x, y, z = q[:, 0], q[:, 1], q[:, 2]
    a = np.tile(rgb(base), (len(q), 1))
    w = 0.0009

    def paint(d, col, k=1.0):
        nonlocal a
        s = (np.clip(0.5 - d / w / 2, 0, 1) * k)[:, None]
        a = a * (1 - s) + rgb(col) * s

    # the sweep: between two arcs seen from the side
    back = -z
    u = np.interp(back, [-0.16, -0.06, 0.02, 0.09, 0.15, 0.175], [0.070, 0.088, 0.078, 0.044, -0.020, -0.070])
    v = np.interp(back, [-0.16, -0.06, 0.02, 0.09, 0.15, 0.175], [0.066, 0.062, 0.030, -0.022, -0.080, -0.110])
    side = np.maximum(y - u, v - y)
    paint(side - 0.0055, dark)
    paint(side - 0.0025, base)
    paint(side, light)
    u2, v2 = u - 0.010 - 0.022 * ramp(-0.04, 0.12, back), v + 0.006 + 0.004 * ramp(-0.04, 0.12, back)
    paint(np.maximum(np.maximum(y - u2, v2 - y), -0.02 - back), dark, 0.55)
    # over the crown: two bands and a thin line between
    paint(np.maximum(np.abs(np.abs(x) - 0.030) - 0.011, 0.040 - y), light)
    paint(np.maximum(np.abs(np.abs(x) - 0.0475) - 0.0022, 0.040 - y), dark)
    # chin
    paint(np.maximum(np.maximum(y + 0.056, -0.120 - y), 0.055 - z) + 0.0, dark)
    paint(np.abs(y + 0.0520) - 0.0018 + 10 * (z < 0.05), light)
    a = a.reshape(2 * n, n, 3)
    if text is not None:
        a = text(a, paint)
    return a.astype(np.float32)


def helmet(soup, fig):
    B = fig.bones
    L = B.look
    U = np.cross(L, X)
    M = np.stack([X, U, L])
    at = B.skull
    place = lambda p: (at + p[0] @ M, p[1] @ M, p[2])
    f = helmet_body
    P, N, T = c.skin(f, (-0.150, -0.150, -0.215), (0.150, 0.150, 0.185), 0.0050)
    m = P[T].mean(1)
    b, y = np.arctan2(np.abs(m[:, 0]), m[:, 2]), m[:, 1]
    d = shell(m)
    port = (y < np.interp(b, *zip(*VISOR['top'])) + 0.001) & (y > np.interp(b, *zip(*VISOR['low'])) - 0.001) & (b < 1.62) & (d < -0.0015)
    hole = (d < -0.0032) & ~port
    under = (y < -0.105) & (unit(N[T].mean(1))[:, 1] < -0.55)
    dark = port | hole | under
    H = subset((P, N, T), ~dark)
    soup.items.append(dict(mat='rider_helmet', node='rider', group='helmet', P=place(H)[0], N=place(H)[1], T=H[2], uv=helmet_uv(H[0])))
    add = lambda mat, p, both=False: soup.items.extend([dict(mat=mat, node='rider', group='helmet', P=place(q)[0], N=place(q)[1], T=q[2], uv=None) for q in ([p] + ([(p[0] * (-1, 1, 1), p[1] * (-1, 1, 1), p[2][:, ::-1])] if both else []))])
    add('helmet_dark', subset((P, N, T), dark))
    # the visor: a smoked pane in the eyeport, a hair over the shell
    r, k = 9, 41
    bs = np.linspace(-1.60, 1.60, k)
    top, low = np.interp(np.abs(bs), *zip(*VISOR['top'])) - 0.0016, np.interp(np.abs(bs), *zip(*VISOR['low'])) + 0.0016
    s = np.linspace(0, 1, r)[:, None]
    yv = low[None] * (1 - s) + top[None] * s
    pane = lambda q: shell(q) - 0.0012
    V = skin_at(pane, np.broadcast_to(bs[None], yv.shape).ravel(), yv.ravel())
    G = pk.grid_tris(r, k)
    n = grad(pane, V)
    e = np.cross(V[G[:, 1]] - V[G[:, 0]], V[G[:, 2]] - V[G[:, 0]])
    G = np.where(((e * n[G[:, 0]]).sum(1) < 0)[:, None], G[:, ::-1], G)
    q = place((V, n, G))
    soup.items.append(dict(mat='rider_visor', node='rider', group='visor', P=q[0], N=q[1], T=q[2], uv=None))
    rim = np.concatenate([V.reshape(r, k, 3)[0], V.reshape(r, k, 3)[1:, -1], V.reshape(r, k, 3)[-1, -2::-1], V.reshape(r, k, 3)[-2:0, 0]])
    add('rubber', pk.tube(rim, 0.0017, 6, closed=True))
    # the lift tab, the rolled edge round the neck, the strap under the chin
    tab = skin_at(pane, np.array([0.0]), np.array([-0.0340]))[0]
    add('rider_plate', pk.bevel_box(tab + (0, 0, 0.002), (0.030, 0.006, 0.006), 0.0018, 2, np.eye(3)))
    a = np.linspace(-math.pi, math.pi, 73)[:-1]
    zc = np.cos(a)
    ye = -0.1255 + 0.018 * np.exp(-(((0.10 * zc) - 0.015) / 0.060) ** 2)
    E = skin_at(shell, a, ye) * (0.975, 1, 0.975)
    add('rubber', pk.tube(E, 0.0058, 8, closed=True))
    way = np.array([(0.080, -0.100, 0.020), (0.072, -0.135, 0.040), (0.040, -0.160, 0.058), (0.0, -0.166, 0.062)])
    way = np.concatenate([way, way[-2::-1] * (-1, 1, 1)])
    band = np.array([(-0.0012, -0.011), (0.0012, -0.011), (0.0012, 0.011), (-0.0012, 0.011)])
    add('strap', pk.sweep(sk.through(way, step=0.012), Z, band, closed_profile=True))


# ---------------------------------------------------------------------------------------------------- gloves

class Hand:
    """the left hand round its grip: x outwards along the bar, y up, z ahead, all square to the bar"""

    def __init__(self, fig, bar):
        a, b = (np.asarray(q, float) for q in bar)
        u = unit(b - a)
        fw = unit(np.cross(u, np.cross(Z, u)))
        up = unit(np.cross(fw, u))
        self.o, self.M = fig.bones.pose.grip, np.stack([u, up, fw])
        self.W = (fig.bones.wrist - self.o) @ self.M.T
        self.E = (fig.bones.elbow - self.o) @ self.M.T
        k = 1.0
        xs = (-0.0340, -0.0118, 0.0102, 0.0310)
        self.fingers = []
        for x, r, s in zip(xs, (0.0112, 0.0116, 0.0114, 0.0104), (1.0, 1.04, 1.0, 0.90)):
            w = [(x, 0.0385, 0.008), (x, 0.0385 + (0.0150 - 0.0385) * s, 0.008 + 0.034 * s), (x + 0.0006, -0.0150, 0.0345), (x + 0.0010, -0.0322, 0.0120)]
            self.fingers.append((np.array(w), r))
        w = [(-0.0340, 0.0385, 0.008), (-0.0350, 0.0345, 0.0470), (-0.0358, 0.0165, 0.0800), (-0.0360, -0.0060, 0.0800)]
        self.fingers[0] = (np.array(w), 0.0110)
        self.thumb = np.array([(-0.026, 0.012, -0.050), (-0.0440, -0.0110, -0.0340), (-0.0470, -0.0305, -0.0060), (-0.0420, -0.0275, 0.0170)])

    def local(self, P):
        return (P - self.o) @ self.M.T

    def world(self, p):
        return self.o + p[0] @ self.M, p[1] @ self.M, p[2]

    def body(self, q):
        W = self.W
        palm = 1e3 * np.ones(len(q))
        for (w, r) in self.fingers:
            palm = c.smin(palm, c.cone(q, W + (w[0, 0] * 0.42, 0.002, 0.010), w[0] - (0, 0.0015, 0.0), 0.0165, r * 1.18), 0.012)
        palm = c.smin(palm, c.cone(q, W + (-0.014, -0.006, 0.006), self.thumb[1], 0.0190, 0.0135), 0.014)
        palm = c.smin(palm, c.cone(q, W + (0.014, -0.006, 0.006), (0.026, 0.0165, -0.0230), 0.0185, 0.0150), 0.014)
        d = palm
        for w, r in self.fingers:
            f = c.cone(q, w[0], w[1], r * 1.10, r)
            f = c.smin(f, c.cone(q, w[1], w[2], r * 1.03, r * 0.95), 0.004)
            f = c.smin(f, c.cone(q, w[2], w[3], r * 0.97, r * 0.86), 0.004)
            d = c.smin(d, f, 0.0045)
        t = self.thumb
        f = c.smin(c.cone(q, t[1], t[2], 0.0132, 0.0120), c.cone(q, t[2], t[3], 0.0120, 0.0102), 0.004)
        d = c.smin(d, f, 0.006)
        # creases over the joints, the bar itself
        for w, r in self.fingers:
            for k in (1, 2):
                a = unit(w[k + 1] - w[k - 1]) if k < 3 else unit(w[k] - w[k - 1])
                s = (q - w[k]) @ a
                near = np.linalg.norm(q - w[k], axis=1) < r * 2.2
                d = d + np.where(near, 0.0007 * np.cos(s * 2 * math.pi / 0.0062) * np.exp(-(s / 0.007) ** 2), 0)
        grip = np.hypot(q[:, 1], q[:, 2]) - 0.0172
        return c.smax(d, -np.maximum(grip, np.abs(q[:, 0]) - 0.12), 0.002)

    def cuff(self, q, grow=0.0):
        a = unit(self.E - self.W)
        lo, hi = self.W - a * 0.012, self.W + a * 0.082
        r = 0.0355 + 0.0125 * np.clip((q - lo) @ a / 0.094, 0, 1)
        t = (q - lo) @ a
        rad = np.linalg.norm(q - lo - t[:, None] * a, axis=1)
        d = rad - r - grow
        return c.smax(c.smax(d, t - 0.094, 0.004), -t, 0.012), t, rad


def gloves(soup, fig, bar):
    h = Hand(fig, bar)

    def f(q):
        d = h.body(q)
        k, t, rad = h.cuff(q)
        d = c.smin(d, k, 0.014)
        # the strap over the wrist, the hem
        s = np.maximum(np.abs(t - 0.030) - 0.011, rad - 0.0440 - 0.0125 * np.clip(t / 0.094, 0, 1))
        return c.smin(d, np.maximum(s, 0.030 - rad), 0.0015)

    lo, hi = np.minimum(h.W, h.E * 0.32 + h.W * 0.68) - 0.065, np.array([0.075, 0.075, 0.110])
    lo = np.minimum(lo, [-0.085, -0.060, -0.10])
    p = c.skin(f, lo, np.maximum(hi, h.W + 0.06), 0.0042)
    P, N, T = p
    q = P[T].mean(1)
    n = unit(N[T].mean(1))
    _, t, rad = h.cuff(q)
    inward = -(n[:, 1] * q[:, 1] + n[:, 2] * q[:, 2]) / np.maximum(np.hypot(q[:, 1], q[:, 2]), 1e-6)
    palm = (inward > 0.25) & (np.hypot(q[:, 1], q[:, 2]) < 0.052)
    strap = (np.abs(t - 0.030) < 0.0112) & (rad > 0.0395)
    back = (n[:, 1] > 0.62) & (q[:, 2] < -0.004) & (np.abs(q[:, 0]) < 0.036) & (t < 0.004)
    hem = (t > 0.034) & (t < 0.095) & (rad > 0.034)
    w = h.world(p)
    for mat, k in (('glove_palm', palm), ('glove_strap', strap & ~palm), ('glove_light', (back | (hem & (np.abs(n[:, 0]) < 0.75) & (n[:, 1] > 0))) & ~palm & ~strap), ('glove', None)):
        k = ~(palm | strap | back | (hem & (np.abs(n[:, 0]) < 0.75) & (n[:, 1] > 0))) if k is None else k
        if k.any():
            soup.add(mat, subset(w, k), node='rider', group='gloves', both=True)

    # the shell over the knuckles, a slip of it on each finger
    def armour(q):
        d = 1e3 * np.ones(len(q))
        for w_, r in h.fingers:
            d = c.smin(d, c.egg(q, w_[0] + (0, 0.0072, -0.006), (0.0125, 0.0100, 0.0205)), 0.006)
        return d

    c_ = c.skin(armour, (-0.062, 0.020, -0.040), (0.060, 0.070, 0.036), 0.0034)
    soup.add('rider_plate', h.world(c_), node='rider', group='gloves', both=True)
    for w_, r in h.fingers:
        m, a = w_[0] * 0.42 + w_[1] * 0.58, unit(w_[1] - w_[0])
        out = unit(np.cross(X, a))
        out = out if out @ (0, 1, 1) > 0 else -out
        R_ = np.stack([X, out, np.cross(X, out)])
        g = lambda q, m=m, out=out, R_=R_, r=r: c.egg(q, m + out * (r * 0.72), (0.0082, 0.0056, 0.0140), R_)
        soup.add('rider_plate', h.world(c.skin(g, m - 0.03, m + 0.03, 0.0032)), node='rider', group='gloves', both=True)


# ---------------------------------------------------------------------------------------------------- boots

SOLE = [(-0.180, -0.016), (-0.180, 0.016), (-0.166, 0.031), (-0.110, 0.034), (-0.050, 0.041), (0.000, 0.050), (0.035, 0.050), (0.066, 0.038), (0.087, 0.014), (0.090, -0.008), (0.076, -0.030), (0.045, -0.043), (0.000, -0.041), (-0.050, -0.030), (-0.110, -0.030), (-0.166, -0.029)]
SHAFT = 0.225


class Foot:
    """the left boot: a ahead along the sole, o over it, x outwards; the ball of the foot stands over the origin"""

    def __init__(self, fig):
        B = fig.bones
        a, o, s = B.foot
        s = s if s[0] > 0 else -s
        self.o, self.M = B.sole, np.stack([a, o, s])
        self.A = (B.ankle - self.o) @ self.M.T
        self.up = unit((B.knee - B.ankle) @ self.M.T)
        self.cap = unit((fig.kneecap - fig.u2 * (fig.kneecap @ fig.u2)) @ self.M.T)
        self.path = c.Path(np.array([self.A + (-0.004, -0.050, 0), self.A, self.A + self.up * 0.07, self.A + self.up * 0.14, self.A + self.up * SHAFT]), up=self.cap)

    def world(self, p):
        return self.o + p[0] @ self.M, p[1] @ self.M, p[2]

    def upper(self, q):
        a, o, x = q[:, 0], q[:, 1], q[:, 2] / 1.10
        w = np.stack([a, o, x], 1)
        d = c.cone(w, (-0.136, 0.046, 0.0), (-0.060, 0.058, 0.002), 0.0405, 0.0380)
        d = c.smin(d, c.cone(w, (-0.060, 0.052, 0.002), (0.004, 0.040, 0.004), 0.0400, 0.0385), 0.020)
        d = c.smin(d, c.cone(w, (0.004, 0.038, 0.004), (0.054, 0.032, 0.001), 0.0385, 0.0300), 0.016)
        d = c.smin(d, c.cone(w, self.A + (0.012, -0.010, 0), (-0.018, 0.064, 0.002), 0.0390, 0.0270), 0.030)
        t, s, u, over = self.path.at(q)
        r = np.interp(t, self.path.knots, [0.042, 0.0480, 0.0500, 0.0570, 0.0660])
        k = np.where(u > 0, 1.0, 1.10)
        d = c.smin(d, np.sqrt(s * s + (u / k) ** 2 + over * over) - r, 0.030)
        return c.smax(d, 0.0060 - o, 0.004), t, s, u, r

    def shaft_top(self, q):
        return (q - self.A) @ self.up


def boots(soup, fig):
    b = Foot(fig)

    def f(q):
        d, t, s, u, r = b.upper(q)
        v = b.shaft_top(q)
        d = c.smax(d, v - SHAFT + 0.004, 0.006)
        # seams and the flex zone's folds over the instep and at the back of the ankle
        fold = np.exp(-((v - 0.010) / 0.032) ** 2) * (q[:, 1] > 0.05)
        return d + 0.0020 * np.cos(v * 2 * math.pi / 0.0135) * fold * (np.abs(s) < 0.045)

    lo, hi = np.array([-0.215, -0.02, -0.085]), np.array([0.110, 0.30, 0.090])
    top = b.A + b.up * SHAFT
    lo, hi = np.minimum(lo, top - 0.085), np.maximum(hi, top + 0.085)
    p = c.skin(f, lo, hi, 0.0058)
    P, N, T = p
    q = P[T].mean(1)
    _, t, s, u, r = b.upper(q)
    v = b.shaft_top(q)
    flex = (np.abs(v - 0.010) < 0.034) & (q[:, 1] > 0.06)
    band = (v > 0.150) & (v < 0.172)
    w = b.world(p)
    for mat, k in (('boot_flex', flex), ('boot_light', band & ~flex), ('boot', ~flex & ~band)):
        soup.add(mat, subset(w, k), node='rider', group='boots', both=True)

    def sole(q):
        a, o, x = q[:, 0], q[:, 1], q[:, 2]
        e = c.flat2(a, x, SOLE)
        low = np.interp(a, [-0.104, -0.096, -0.060, -0.045], [-0.0150, 0.0040, 0.0040, -0.0010])
        tread = 0.0012 * (np.cos(a * 2 * math.pi / 0.012) > 0.3) * (o < 0.004)
        return c.smax(c.smax(e - 0.0015, o - 0.0150, 0.004), low + tread - o, 0.002)

    soup.add('boot_sole', b.world(c.skin(sole, (-0.19, -0.022, -0.055), (0.10, 0.022, 0.060), 0.0046)), node='rider', group='boots', both=True)

    # hard shells: shin, calf, ankle, the slider at the toe
    def plate(q, which):
        d, t, s, u, r = b.upper(q)
        v = b.shaft_top(q)
        w = np.arctan2(s, u)
        if which == 'shin':
            e = np.maximum(np.abs(w) * 0.058 - 0.036 - 0.010 * np.clip(v / SHAFT, 0, 1), np.abs(v - 0.128) - 0.078)
            rise = 0.0060
        elif which == 'calf':
            e = np.maximum((math.pi - np.abs(w)) * 0.060 - 0.034, np.abs(v - 0.120) - 0.062)
            rise = 0.0055
        elif which == 'heel':
            e = np.maximum(np.abs(q[:, 1] - 0.050) - 0.026, q[:, 0] + 0.118)
            rise = 0.0050
        else:
            e = np.hypot((q[:, 0] - 0.040) / 0.044, (q[:, 1] - 0.034) / 0.017) * 0.017 - 0.017
            e = np.maximum(e, 0.018 - q[:, 2])
            rise = 0.0065
        return c.smax(c.smax(d - rise, e, 0.0045), -(d + 0.003), 0.0)

    for which, mat in (('shin', 'boot_plate'), ('calf', 'rider_plate'), ('heel', 'rider_plate'), ('toe', 'slider')):
        soup.add(mat, b.world(c.skin(lambda q: plate(q, which), lo, hi, 0.0050)), node='rider', group='boots', both=True)
    # the pivot at the ankle, the collar round the leg
    for s in (1, -1):
        at = b.A + (0.002, -0.002, s * 0.046)
        soup.add('rider_plate', b.world(pk.lathe([(0.0225, -0.012), (0.0225, 0.0050), (0.0200, 0.0075), (0.0100, 0.0080), (0.0090, 0.0060), (0.0, 0.0060)], at, (0, 0, s), 22)), node='rider', group='boots', both=True)
        soup.add('bolt', b.world(pk.lathe([(0.0062, 0.004), (0.0062, 0.0082), (0.0046, 0.0090), (0.0, 0.0090)], at, (0, 0, s), 12)), node='rider', group='boots', both=True)
    a = np.linspace(0, 2 * math.pi, 37)[:-1]
    cap, side = b.cap, unit(np.cross(b.up, b.cap))
    ring = top - b.up * 0.006 + (np.cos(a) * np.where(np.cos(a) > 0, 0.0640, 0.0700))[:, None] * cap + (np.sin(a) * 0.0640)[:, None] * side
    soup.add('boot_flex', b.world(pk.tube(ring, 0.0062, 8, closed=True)), node='rider', group='boots', both=True)


# ---------------------------------------------------------------------------------------------------- armour on the leather

def shells(soup, fig):
    B = fig.bones
    f = fig.left

    def patch(mat, at, out, along, size, rise, step=0.0050, power=3.0, ribs=0.0):
        """a hard shell on the leather: laid over the body round a point, its outline a rounded box in the plane square to `out`"""
        out = unit(out)
        a = unit(along - out * (along @ out))
        s = np.cross(out, a)
        # the skin under it
        t = np.linspace(-0.09, 0.12, 60)
        g = f(at + out * t[:, None])
        at = at + out * t[np.nonzero(g < 0)[0].max()]

        def d(P):
            q = P - at
            u, v, w = q @ s, q @ a, q @ out
            e = ((np.abs(u) / size[0]) ** power + (np.abs(v) / size[1]) ** power) ** (1 / power)
            h = rise * (1 - 0.35 * np.clip(e, 0, 1) ** 2) + ribs * np.cos(v * 2 * math.pi / 0.020)
            b = f(P)
            return c.smax(c.smax(b - h, (e - 1) * min(size), rise * 0.55), np.maximum(-(b + 0.004), -w - 0.05), 0.0)

        m = max(size) * 1.25 + 0.02
        soup.add(mat, c.skin(d, at - m, at + m, step), node='rider', group='shells', both=True)

    x = v3(1, 0, 0)
    c7, up, back = B.at(1.0)
    patch('rider_plate', fig.cup_at, unit(x * 0.85 + back * 0.62 + up * 0.10), fig.w1, (0.047, 0.056), 0.0085, power=2.6)
    patch('rider_light', fig.cup_at, unit(x * 0.85 + back * 0.62 + up * 0.10), fig.w1, (0.030, 0.038), 0.0120, power=2.6)
    patch('rider_plate', B.elbow + fig.w2 * 0.030, fig.elbow_out, fig.w2, (0.027, 0.050), 0.0080, power=2.6)
    patch('slider', B.elbow + fig.w2 * 0.026, fig.elbow_out, fig.w2, (0.017, 0.030), 0.0125, 0.0045, power=2.6)
    n = unit(fig.kneecap * 0.62 + x * 0.80 - fig.u2 * (x @ fig.u2))
    patch('slider', B.knee + fig.u2 * 0.030, n, fig.u2, (0.042, 0.053), 0.0240, power=3.0)
    patch('slider_light', B.knee + fig.u2 * 0.030, n, fig.u2, (0.027, 0.036), 0.0262, power=3.0)
    # the collar round the neck
    s0 = 1.035
    p, u, b = B.at(s0)
    a = np.linspace(0, 2 * math.pi, 41)[:-1]
    w, bk, fr = (np.interp(s0, fig._t, k) for k in fig._trunk[:3])
    ring = p + (np.sin(a) * w * 1.02)[:, None] * x + (np.cos(a) * np.where(np.cos(a) > 0, bk, fr) * 1.02)[:, None] * b
    soup.add('collar', pk.tube(ring, 0.0085, 8, closed=True), node='rider', group='shells')


def covered(fig, bar):
    """→ test for places of the suit that helmet, gloves and boots hide"""
    B = fig.bones
    h = Hand(fig, bar)
    axis = unit(h.E - h.W)

    def gone(P):
        Q = np.concatenate([np.abs(P[:, :1]), P[:, 1:]], 1)
        shank = ((Q - B.ankle) @ -fig.u2 < SHAFT - 0.020) & (np.linalg.norm(np.cross(Q - B.ankle, fig.u2), axis=1) < 0.10) & (Q[:, 1] < B.knee[1] - 0.05)
        q = h.local(Q)
        t = (q - h.W) @ axis
        hand = (t < 0.066) & (np.linalg.norm(q - h.W - t[:, None] * axis, axis=1) < 0.09)
        neck = (Q - B.skull) @ B.neck > -0.105
        return shank | hand | (neck & (Q[:, 0] < 0.12))

    return gone


def gear(soup, fig, bar):
    helmet(soup, fig)
    gloves(soup, fig, bar)
    boots(soup, fig)
    shells(soup, fig)

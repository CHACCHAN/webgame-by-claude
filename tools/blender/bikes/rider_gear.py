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


def plate_on(f, at, out, along, size, rise, step=0.0050, power=3.0, ribs=0.0, pitch=0.020, deep=0.004, slope=0.35, soft=0.55, field=None):
    """
    a hard shell on the skin f = 0 round a place: its outline a rounded box in the plane square to `out`, `along` = its long way.
    field: the half sizes of a smaller box on it that has a colour of its own → [inside it, the rest]
    """
    out = unit(out)
    a = unit(along - out * (along @ out))
    s = np.cross(out, a)
    t = np.linspace(-0.09, 0.12, 220)
    g = f(at + out * t[:, None])
    at = at + out * t[np.nonzero(g < 0)[0].max()]

    def d(P):
        q = P - at
        u, v, w = q @ s, q @ a, q @ out
        e = ((np.abs(u) / size[0]) ** power + (np.abs(v) / size[1]) ** power) ** (1 / power)
        h = rise * (1 - slope * np.clip(e, 0, 1) ** 2) + ribs * np.cos(v * 2 * math.pi / pitch)
        b = f(P)
        return np.maximum(c.smax(b - h, (e - 1) * min(size), rise * soft), np.maximum(-(b + deep), -w - 0.05))

    m = max(size) * 1.25 + 0.02
    p = c.skin(d, at - m, at + m, step)
    # what lies under the skin is never seen
    p = subset(p, f(p[0][p[2]].mean(1)) > -deep * 0.6)
    if field is None:
        return p
    return c.split(p, lambda P: np.maximum(((np.abs((P - at) @ s) / field[0]) ** power + (np.abs((P - at) @ a) / field[1]) ** power) ** (1 / power) - 1, -((P - at) @ out + 0.004) / 0.01) * min(field))


# ---------------------------------------------------------------------------------------------------- helmet

_LOW = np.array([(-0.140, 0.092, 0.130, 0.088, 2.3), (-0.118, 0.103, 0.153, 0.104, 2.35), (-0.085, 0.114, 0.162, 0.126, 2.3), (-0.050, 0.1225, 0.163, 0.147, 2.2), (-0.015, 0.1270, 0.159, 0.162, 2.1), (0.020, 0.1285, 0.153, 0.168, 2.05), (0.030, 0.1283, 0.151, 0.168, 2.05)])
LID = dict(top=((0.0, 0.056), (0.7, 0.054), (1.2, 0.045), (1.50, 0.030), (1.62, 0.014)), low=((0.0, -0.040), (0.5, -0.040), (0.9, -0.030), (1.25, -0.016), (1.50, -0.006), (1.62, 0.006)))


def lid(k, b):
    """the eye opening's upper and lower line: height by bearing"""
    t = np.array(LID[k])
    return _pchip(t[:, 0], t[:, 1], np.clip(b, 0, t[-1, 0]))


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


def port(q):
    """the eye opening's line on the skin, < 0 inside it"""
    b, y = np.arctan2(np.abs(q[:, 0]), q[:, 2]), q[:, 1]
    return np.maximum(np.maximum(y - lid('top', b), lid('low', b) - y), (b - 1.60) * 0.13)


def rim_of(z):
    """the lower edge's height: lowest at the chin and the nape, higher over the shoulders"""
    return -0.128 + 0.018 * np.exp(-((z - 0.015) / 0.060) ** 2)


def helmet_body(q):
    x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
    s = shell(q)
    # a duck's tail over the nape, ending in a step the air leaves by, a second, lower one under it (each dives into the
    # shell where it runs out, so that it ends in a clean line)
    side = 1 - ramp(0.052, 0.098, x)
    h = 0.0205 * ramp(0.122, 0.046, y) ** 1.3 * side * ramp(0.035, -0.060, z) - 0.0045
    d = c.smin(s, c.smax(s - h, (0.040 + 1.6 * x * x) - y, 0.0050), 0.0055)
    h = 0.0105 * ramp(-0.015, -0.070, y) * (1 - ramp(0.042, 0.080, x)) * ramp(0.02, -0.06, z) - 0.0045
    d = c.smin(d, c.smax(s - h, (-0.076 + 1.2 * x * x) - y, 0.0040), 0.0055)
    return c.smax(d, rim_of(z) - y, 0.012)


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

    def add(mat, p, both=False, uv=None, group='helmet'):
        for q in [p] + ([(p[0] * (-1, 1, 1), p[1] * (-1, 1, 1), p[2][:, ::-1])] if both else []):
            soup.items.append(dict(mat=mat, node='head', group=group, P=at + q[0] @ M, N=q[1] @ M, T=q[2], uv=None if uv is None else uv(q[0])))

    p = c.skin(helmet_body, (-0.150, -0.150, -0.215), (0.150, 0.150, 0.185), 0.0036)
    for mat, q in c.parted(p, ('gone', port), ('helmet_dark', lambda q: np.maximum(q[:, 1] - rim_of(q[:, 2]) - 0.0050, shell(q) + 0.0010)), ('rider_helmet', None)):
        if mat != 'gone':
            add(mat, q, uv=helmet_uv if mat == 'rider_helmet' else None)
    # the visor: a smoked pane a hair over the shell, its rubber round it
    r, k = 9, 41
    bs = np.linspace(-1.585, 1.585, k)
    top, low = lid('top', np.abs(bs)) - 0.0012, lid('low', np.abs(bs)) + 0.0012
    s = np.linspace(0, 1, r)[:, None]
    yv = low[None] * (1 - s) + top[None] * s
    pane = lambda q: shell(q) - 0.0016
    V = skin_at(pane, np.broadcast_to(bs[None], yv.shape).ravel(), yv.ravel())
    G = pk.grid_tris(r, k)
    n = grad(pane, V)
    e = np.cross(V[G[:, 1]] - V[G[:, 0]], V[G[:, 2]] - V[G[:, 0]])
    G = np.where(((e * n[G[:, 0]]).sum(1) < 0)[:, None], G[:, ::-1], G)
    add('rider_visor', (V, n, G), group='visor')
    W = V.reshape(r, k, 3)
    rim = np.concatenate([W[0], W[1:, -1], W[-1, -2::-1], W[-2:0:-1, 0]])
    add('rubber', pk.tube(rim, 0.0021, 6, closed=True))
    tab = skin_at(pane, np.array([0.0]), np.array([-0.0325]))[0]
    add('rubber', pk.bevel_box(tab + (0, 0, 0.0015), (0.034, 0.0055, 0.0060), 0.0018, 2, np.eye(3)))
    # the covers of the visor's hinges with their buttons
    for sg in (1, -1):
        q = skin_at(shell, np.array([sg * 1.545]), np.array([0.0115]))
        o = grad(shell, q)[0]
        add('rider_helmet', plate_on(shell, q[0], o, unit(v3(0, 0.10, -1)), (0.0255, 0.0310), 0.0046, 0.0028, power=2.15, slope=0.05), uv=helmet_uv)
        add('helmet_dark', pk.lathe([(0.0082, 0.0020), (0.0082, 0.0054), (0.0070, 0.0062), (0.0030, 0.0062), (0.0024, 0.0050), (0.0, 0.0050)], q[0], o, 20))
    # vents: two on the brow, the wide one on the chin with its bars, a slot either side, the way out under the tail
    up = v3(0, 1, 0)

    def mount(mat, bearing, y, size, rise, both, along=None, **kw):
        q = skin_at(shell, np.array([bearing]), np.array([y]))
        o = grad(shell, q)[0]
        add(mat, plate_on(shell, q[0], o, unit(np.cross(up, o)) if along is None else along, size, rise, 0.0030, **kw), both)

    mount('helmet_dark', 0.300, 0.0880, (0.0068, 0.0185), 0.0052, True, power=3.0, slope=0.15)
    mount('mesh_dark', 0.300, 0.0800, (0.0034, 0.0125), 0.0030, True, power=4.0, slope=0.0)
    mount('helmet_dark', 0.0, -0.0860, (0.0115, 0.0370), 0.0040, False, power=3.4, slope=0.10)
    mount('mesh_dark', 0.0, -0.0860, (0.0062, 0.0300), 0.0058, False, power=5.0, slope=0.0, ribs=0.0008, pitch=0.0066)
    mount('helmet_dark', 0.60, -0.0830, (0.0060, 0.0145), 0.0034, True, power=3.0)
    mount('mesh_dark', math.pi - 0.17, 0.0250, (0.0095, 0.0200), 0.0032, True, power=4.0, slope=0.0, ribs=0.0007, pitch=0.0080)
    # the rolled rubber round the neck's opening, the strap close under the chin
    a = np.linspace(-math.pi, math.pi, 73)[:-1]
    E = skin_at(shell, a, rim_of(0.11 * np.cos(a)) + 0.0020) * (0.975, 1, 0.975)
    add('rubber', pk.tube(E, 0.0054, 8, closed=True))
    way = np.array([(0.072, -0.108, 0.012), (0.066, -0.132, 0.026), (0.040, -0.149, 0.040), (0.0, -0.153, 0.044)])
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
    axis = unit(h.E - h.W)
    over = unit(v3(0, 1, 0) - axis * axis[1])

    def f(q):
        d = h.body(q)
        k, t, rad = h.cuff(q)
        d = c.smin(d, k, 0.014)
        # the strap over the wrist
        s = np.maximum(np.abs(t - 0.030) - 0.0105, rad - 0.0440 - 0.0125 * np.clip(t / 0.094, 0, 1))
        d = c.smin(d, np.maximum(s, 0.030 - rad), 0.0015)
        # seams: along the back of the hand, round the gauntlet
        seam = np.exp(-(((np.abs(q[:, 0] + 0.001) - 0.0125) / 0.0012) ** 2)) * (q[:, 1] > 0.020) * (q[:, 2] < -0.012) * (t < 0.010)
        return d + 0.0007 * seam + 0.0008 * np.exp(-(((t - 0.0555) / 0.0013) ** 2))

    lo = np.minimum(np.minimum(h.W, h.W + axis * 0.10) - 0.065, [-0.085, -0.060, -0.10])
    hi = np.maximum(np.maximum(h.W, h.W + axis * 0.10) + 0.065, [0.075, 0.075, 0.110])
    p = c.skin(f, lo, hi, 0.0036)

    def round_(q):
        r = q - h.W - ((q - h.W) @ axis)[:, None] * axis
        return np.arccos(np.clip((r @ over) / np.maximum(np.linalg.norm(r, axis=1), 1e-9), -1, 1))

    t_of = lambda q: (q - h.W) @ axis + 0.012
    rad = lambda q: np.linalg.norm(q - h.W - ((q - h.W) @ axis)[:, None] * axis, axis=1)
    far = lambda q: np.hypot(q[:, 1], q[:, 2])
    palm = lambda q: np.minimum(np.maximum(far(q) - 0.0335, np.abs(q[:, 0]) - 0.080), np.maximum(np.maximum(q[:, 1] - 0.0110, q[:, 2] + 0.018), t_of(q) - 0.016))
    strap = lambda q: np.maximum(np.maximum(np.abs(t_of(q) - 0.030) - 0.0112, 0.0385 - rad(q)), round_(q) * 0.05 - 0.130)
    back = lambda q: np.maximum(np.maximum(np.abs(q[:, 0] + 0.001) - 0.0125, 0.0290 - q[:, 1]), np.maximum(q[:, 2] + 0.012, t_of(q) - 0.010))
    cuff = lambda q: np.maximum(np.maximum(round_(q) * 0.05 - 0.052, np.abs(t_of(q) - 0.0715) - 0.0140), 0.036 - rad(q))
    for mat, q in c.parted(p, ('glove_palm', palm), ('glove_strap', strap), ('glove_light', back), ('glove_light', cuff), ('glove', None)):
        soup.add(mat, h.world(q), node='rider', group='gloves', both=True)

    # one hard shell over the four knuckles, a slip of it on each finger
    def armour(q):
        d = 1e3 * np.ones(len(q))
        for w_, r in h.fingers:
            d = c.smin(d, c.egg(q, w_[0] + (0, 0.0046, -0.0040), (0.0128, 0.0094, 0.0180)), 0.0100)
        return d

    soup.add('rider_plate', h.world(c.skin(armour, (-0.062, 0.020, -0.040), (0.060, 0.070, 0.036), 0.0030)), node='rider', group='gloves', both=True)
    for w_, r in h.fingers:
        m, a = w_[0] * 0.40 + w_[1] * 0.60, unit(w_[1] - w_[0])
        out = unit(np.cross(X, a))
        out = out if out @ (0, 1, 1) > 0 else -out
        R_ = np.stack([X, out, np.cross(X, out)])
        g = lambda q, m=m, out=out, R_=R_, r=r: c.egg(q, m + out * (r * 0.70), (0.0076, 0.0050, 0.0125), R_)
        soup.add('glove_strap', h.world(c.skin(g, m - 0.03, m + 0.03, 0.0030)), node='rider', group='gloves', both=True)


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
        # the flex zone's folds over the instep and behind the ankle, the welt over the sole, a seam round the toe's cap
        fold = np.exp(-((v - 0.012) / 0.034) ** 2) * ramp(0.055, 0.075, q[:, 1])
        d = d + 0.0018 * np.cos(v * 2 * math.pi / 0.0140) * fold
        d = d - 0.0016 * np.exp(-((q[:, 1] - 0.0185) / 0.0022) ** 2)
        return d + 0.0008 * np.exp(-((q[:, 0] - 0.030 - 0.25 * (q[:, 1] - 0.03)) / 0.0013) ** 2)

    lo, hi = np.array([-0.215, -0.02, -0.085]), np.array([0.110, 0.30, 0.090])
    top = b.A + b.up * SHAFT
    lo, hi = np.minimum(lo, top - 0.085), np.maximum(hi, top + 0.085)
    p = c.skin(f, lo, hi, 0.0050)
    v = b.shaft_top
    flex = lambda q: np.maximum(np.abs(v(q) - 0.012) - 0.036, 0.062 - q[:, 1])
    band = lambda q: np.abs(v(q) - 0.163) - 0.010
    for mat, q in c.parted(p, ('boot_flex', flex), ('boot_light', band), ('boot', None)):
        soup.add(mat, b.world(q), node='rider', group='boots', both=True)

    def sole(q):
        a, o, x = q[:, 0], q[:, 1], q[:, 2]
        e = c.flat2(a, x, SOLE)
        low = np.interp(a, [-0.104, -0.096, -0.060, -0.045], [-0.0150, 0.0040, 0.0040, -0.0010])
        return c.smax(c.smax(e - 0.0015, o - 0.0150, 0.004), low - o, 0.002)

    soup.add('boot_sole', b.world(c.skin(sole, (-0.19, -0.022, -0.055), (0.10, 0.022, 0.060), 0.0036)), node='rider', group='boots', both=True)

    # hard shells: shin, calf, heel, the slider at the toe
    def plate(q, which):
        d, t, s, u, r = b.upper(q)
        v_ = b.shaft_top(q)
        w = np.arctan2(s, u)
        if which == 'shin':
            e = np.maximum(np.abs(w) * 0.058 - 0.034 - 0.010 * np.clip(v_ / SHAFT, 0, 1), np.abs(v_ - 0.132) - 0.070)
            e = np.maximum(e, 0.115 - q[:, 1])
            rise = 0.0062
        elif which == 'calf':
            e = np.maximum((math.pi - np.abs(w)) * 0.060 - 0.034, np.abs(v_ - 0.120) - 0.062)
            rise = 0.0055
        elif which == 'heel':
            e = np.maximum(np.abs(q[:, 1] - 0.050) - 0.026, q[:, 0] + 0.118)
            rise = 0.0050
        else:
            e = np.hypot((q[:, 0] - 0.040) / 0.044, (q[:, 1] - 0.034) / 0.017) * 0.017 - 0.017
            e = np.maximum(e, 0.018 - q[:, 2])
            rise = 0.0065
        return np.maximum(c.smax(d - rise, e, 0.0045), -(d + 0.003))

    for which, mat in (('shin', 'boot_plate'), ('calf', 'rider_plate'), ('heel', 'rider_plate'), ('toe', 'slider')):
        q = c.skin(lambda q: plate(q, which), lo, hi, 0.0044)
        q = subset(q, b.upper(q[0][q[2]].mean(1))[0] > -0.0015)
        soup.add(mat, b.world(q), node='rider', group='boots', both=True)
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
    add = lambda mat, *a, **kw: soup.add(mat, plate_on(f, *a, **kw), node='rider', group='shells', both=True)
    x = v3(1, 0, 0)
    c7, up, back = B.at(1.0)
    out = unit(x * 0.85 + back * 0.62 + up * 0.10)
    def two(mats, *a, **kw):
        for m, p in zip(mats, plate_on(f, *a, **kw)):
            soup.add(m, p, node='rider', group='shells', both=True)

    two(('rider_light', 'rider_plate'), fig.cup_at, out, fig.w1, (0.047, 0.056), 0.0105, power=2.6, field=(0.029, 0.037), slope=0.45)
    add('rider_plate', B.elbow + fig.w2 * 0.030, fig.elbow_out, fig.w2, (0.027, 0.050), 0.0080, step=0.0044, power=2.6)
    add('slider', B.elbow + fig.w2 * 0.026, fig.elbow_out, fig.w2, (0.017, 0.030), 0.0130, step=0.0040, power=2.6)
    n = unit(fig.kneecap * 0.62 + x * 0.80 - fig.u2 * (x @ fig.u2))
    two(('slider_light', 'slider'), B.knee + fig.u2 * 0.030, n, fig.u2, (0.042, 0.053), 0.0250, power=3.0, field=(0.026, 0.035))
    # the neck in its knitted roll, the suit's collar round it (with the helmet: the rider's own eye stands between them)
    s0 = 1.035
    p, u, b = B.at(s0)
    a = np.linspace(0, 2 * math.pi, 41)[:-1]
    w, bk, fr = (np.interp(s0, fig._t, k) for k in fig._trunk[:3])
    ring = p + (np.sin(a) * w * 1.02)[:, None] * x + (np.cos(a) * np.where(np.cos(a) > 0, bk, fr) * 1.02)[:, None] * b
    soup.add('collar', pk.tube(ring, 0.0085, 8, closed=True), node='head', group='shells')
    foot, head = B.at(0.985)[0], B.skull + B.neck * -0.052
    neck = lambda q: c.cone(q, foot, head, 0.0610, 0.0640) + 0.0012 * np.cos((q - foot) @ B.neck * 2 * math.pi / 0.013)
    soup.add('collar', c.skin(neck, np.minimum(foot, head) - 0.08, np.maximum(foot, head) + 0.08, 0.0055, lambda m: ((m - foot) @ B.neck > -0.02) & ((head - m) @ B.neck > 0.0)), node='head', group='shells')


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

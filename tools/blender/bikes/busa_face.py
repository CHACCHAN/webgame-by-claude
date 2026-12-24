"""
The Hayabusa's face and cockpit: the tall lamp (a reflector over a projector behind one clear cover), the screen, mirrors,
instruments, the dark linings behind the painted panels, screws, the filler cap, the lettering (our own shapes, drawn here:
nothing is cut from a photograph).
"""
import math

import numpy as np

import busa_body as B
import busa_gear as G
import busa_panels as BP
import cast as c
import fitkit as fk
import panelkit as pk
import running as R
import skinkit as K
import surfkit as sk
from bikeparts import screw

X, Y, Z = np.eye(3)
OUT = c.unit(np.array([0.0, 0.45, 0.893]))           # square to the lamp's cover
DOWN = c.unit(np.array([0.0, -0.893, 0.45]))         # along it, from its top to its foot
COLS, FIELDS = 8, 9                                # the reflector's mirrors across and down
LENS_S, LENS_R = 0.1580, 0.0290                      # the projector: how far down the cover, its ball


ORIGIN = np.array([0.0, 0.929, 0.8215])


def lamp_ground(rows, cols):
    """the lamp's opening as a net over its left half: rows from its upper edge to its foot, columns from the middle to the side →
    (x, way down, share across, share down) and how far out of the plane through ORIGIN the paint's edge and the clear cover are"""
    flat = lambda P: np.stack([P[:, 0], (P - ORIGIN) @ DOWN, (P - ORIGIN) @ OUT], 1)
    v, u = np.linspace(0, 1, rows), np.linspace(0, 1, cols)
    top, side = (B.space(getattr(B, n)) for n in ('LAMP_TOP', 'LAMP_SIDE'))
    top[0, 0] = side[-1, 0] = 0
    S, E = flat(_even(side, rows)), flat(_even(top, cols))
    # the cover's own profile on the middle plane, as the photographs have it from the side
    y = np.linspace(0.70, 0.96, 200)
    m = flat(np.stack([0 * y, y, B.ENVELOPE.f.front(y)], 1))[::-1]
    s = S[-1, 1] * v
    M = np.stack([0 * v, s, np.interp(s, m[:, 1], m[:, 2])], 1)
    drop = np.maximum(1 - v / 0.12, 0)[:, None] ** 2
    x = S[:, :1] * u[None]
    d = M[:, 1:2] * (1 - u)[None] + S[:, 1:2] * u[None] + (E[:, 1] - (E[0, 1] * (1 - u) + E[-1, 1] * u))[None] * drop
    edge = np.broadcast_to(S[:, 2:3], x.shape) + (E[:, 2] - E[-1, 2])[None] * drop
    # out of the edge with a round shoulder, over to the middle's profile
    g = np.maximum(1 - u ** 2.5, 0) ** 0.62
    near = np.clip(d - (E[:, 1])[None], 0, 1) / 0.070
    k = (1 - np.clip(1 - near, 0, 1) ** 2.4) * (1 - np.clip((v - 0.86) / 0.14, 0, 1) ** 2.6)[:, None] ** 0.6
    out = edge + np.maximum(M[:, 2:3] - edge, 0.0015) * g[None] * k
    q = np.stack([x, d, np.broadcast_to(u, x.shape), np.broadcast_to(v[:, None], x.shape)], -1).reshape(-1, 4)
    return q, edge.reshape(-1), out.reshape(-1), (rows, cols)


def lamp_at(q, out):
    return ORIGIN + q[:, :1] * X + q[:, 1:2] * DOWN + np.reshape(out, (-1, 1)) * OUT


def mirrored(P, N, T):
    """a left half with its right one"""
    n = len(P)
    return np.concatenate([P, P * (-1, 1, 1)]), np.concatenate([N, N * (-1, 1, 1)]), np.concatenate([T, T[:, ::-1] + n])


def lamp(soup):
    whole = lambda V, r, m: np.concatenate([V.reshape(r, m, 3)[:, :0:-1] * (-1, 1, 1), V.reshape(r, m, 3)], 1).reshape(-1, 3)

    def net(V, r, m, deg):
        V, N, T = pk.facet(whole(V, r, m), pk.grid_tris(r, 2 * m - 1), deg)
        return (V, N, T) if (N @ OUT).mean() > 0 else (V, -N, T[:, ::-1])

    q, edge, out, (r, m) = lamp_ground(44, 18)
    soup.add('lamp_cover', net(lamp_at(q, out - 0.0008), r, m, 80), group='lamp_cover')

    def deep(x, s):
        # how far behind the opening's edge the mirrors lie: a tall bowl, under it a round one for the projector
        a = np.maximum(1 - (x / 0.078) ** 2 - ((s - 0.060) / 0.086) ** 2, 0)
        b = np.maximum(1 - (x / 0.052) ** 2 - ((s - LENS_S) / 0.044) ** 2, 0)
        return 0.0090 + 0.040 * a ** 0.7 + 0.046 * b ** 0.7

    place = lambda q, edge: lamp_at(q, edge - deep(q[:, 0], q[:, 1]))
    # the reflector: rows of small mirrors, each a little domed, so that each shows a small picture of its own
    q, edge, out, (gr, gm) = lamp_ground(201, COLS // 2 + 1)
    G0 = place(q, edge).reshape(gr, gm, 3)
    rows = np.linspace(0.02, 0.60, FIELDS + 1)
    rnd = np.random.default_rng(11)
    Ps, Ns, uv = [], [], []
    for j in range(FIELDS):
        a, b = (int(round(rows[n] * 200)) for n in (j, j + 1))
        for i in range(COLS // 2):
            Q = np.array([G0[a, i], G0[a, i + 1], G0[b, i + 1], G0[b, i]])
            Q = Q.mean(0) + (Q - Q.mean(0)) * 0.985
            for s in (1, -1):
                R_ = Q * (s, 1, 1)
                n = c.unit(np.cross(R_[1] - R_[0], R_[3] - R_[0]))
                n = n if n @ OUT > 0 else -n
                n = c.unit(n + rnd.normal(0, 0.055, 3))
                Ps.append(R_)
                Ns.append(c.unit(n + (R_ - R_.mean(0)) / 0.0090 * 0.20))
                x = np.array([i, i + 1, i + 1, i]) / COLS * s
                uv.append(np.stack([0.25 + 0.49 * x, 1 - np.array([j, j, j + 1, j + 1]) / FIELDS], 1))
    F = np.arange(len(Ps) * 4).reshape(-1, 4)
    T = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])
    Ps, Ns, uv = np.concatenate(Ps), np.concatenate(Ns), np.concatenate(uv)
    f = np.cross(Ps[T[:, 1]] - Ps[T[:, 0]], Ps[T[:, 2]] - Ps[T[:, 0]])
    bad = (f * Ns[T[:, 0]]).sum(1) < 0
    T[bad] = T[bad][:, ::-1]
    soup.add('headlight', (Ps, Ns, T), uv, group='lamps')
    # behind and under it the bright plate, up to a dark wall along the opening's edge
    q, edge, out, (r, m) = lamp_ground(48, 14)
    H = place(q, edge) - OUT * 0.0010
    soup.add('lamp_chrome', net(H, r, m, 50), group='lamps')
    top, side = (B.space(getattr(B, n)) for n in ('LAMP_TOP', 'LAMP_SIDE'))
    L = np.concatenate([_even(top, 30), _even(side, 70)[1:]])
    inward = np.array([0, 0.845, 0.850]) - L
    inward = c.unit(inward - (inward @ OUT)[:, None] * OUT)
    W = np.stack([L - OUT * 0.0010 + inward * 0.0004, L - OUT * 0.0095 + inward * 0.0016])
    V, N, T = pk.facet(W.reshape(-1, 3), pk.grid_tris(2, len(L)), 50)
    if (N * (np.array([0, 0.845, 0.80]) - V)).sum() < 0:
        N, T = -N, T[:, ::-1]
    soup.add('lamp_black', (V, N, T), both=True, group='lamps')
    # the bridge between the two bowls
    k = int(round(0.615 * 47))
    ridge = place(q, edge).reshape(r, m, 3)[k]
    ridge = np.concatenate([ridge[:0:-1] * (-1, 1, 1), ridge]) + OUT * 0.0030
    soup.add('lamp_silver', pk.tube(ridge, 0.0036, 8), group='lamps')
    # the bulb's cap in the reflector
    mid = lambda s: (lambda a: ORIGIN + DOWN * s + OUT * np.interp(s, q[:, 1].reshape(r, m)[:, 0], edge.reshape(r, m)[:, 0]) - OUT * a)
    ax = c.unit(np.array([0, 0.12, 1.0]))
    soup.add('lamp_chrome', pk.lathe([(0.0130, -0.0100), (0.0130, 0.0160), (0.0118, 0.0195), (0.0070, 0.0215), (0.0, 0.0220)], mid(0.060)(float(deep(0.0, 0.060)) - 0.002), ax, 18), group='lamps')
    # the projector: a glass ball in a bright ring, on a tube that goes back into the dark
    ax = c.unit(np.array([0, 0.22, 1.0]))
    at = mid(LENS_S)(0.0060)
    t = np.linspace(0, math.pi / 2, 8)
    dome = [(LENS_R * 0.90 * math.cos(a), -0.0080 + 0.0150 * math.sin(a)) for a in t]
    P, N, T, _ = fk.turn(dome, at, ax, 28, vs=1 - t / (math.pi / 2))
    P, N, T = K.wound(P, N, T)
    if (N @ ax).mean() < 0:
        N, T = -N, T[:, ::-1]
    e1, e2, _ = pk.basis(ax, Y)
    d = P - at
    soup.add('headlight', (P, N, T), np.stack([0.75 + d @ e1 / LENS_R * 0.24, 0.5 + d @ e2 / LENS_R * 0.48], 1), group='lamps')
    ring_ = [(LENS_R * 0.88, -0.0120), (LENS_R * 0.92, -0.0010), (LENS_R * 1.01, 0.0035), (LENS_R * 1.12, 0.0030), (LENS_R * 1.18, -0.0020), (LENS_R * 1.18, -0.0300)]
    soup.add('lamp_silver', pk.lathe(ring_[::-1], at, ax, 32), group='lamps')
    # the parking lamp at the foot
    soup.add('lamp_silver', pk.lathe([(0.0115, -0.0040), (0.0100, 0.0005), (0.0078, 0.0022), (0.0, 0.0045)], mid(0.2080)(0.0070), OUT, 14), group='lamps')


def lamp_pictures(n=256):
    """what lights up: the reflector's mirrors (left half: across and down the net of `lamp`), the projector's ball (right half)"""
    U, V = fk.grid_uv(2 * n, n)
    x, y = np.clip((U - 0.005) / 0.49, 0, 0.9999) * COLS, np.clip(1 - V, 0, 0.9999) * FIELDS
    i, j = x.astype(int), y.astype(int)
    fx, fy = np.abs(x - i - 0.5), np.abs(y - j - 0.5)
    r = np.random.default_rng(4)
    own = (0.55 + 0.45 * r.random((FIELDS, COLS)))[j, i]
    far = np.hypot((x - COLS / 2) / (COLS * 0.5), (y - FIELDS * 0.47) / (FIELDS * 0.52))
    a = own * (0.55 + 0.45 * np.exp(-(far / 0.75) ** 2)) * (1 - 0.55 * sk.ramp(0.41, 0.5, fx)) * (1 - 0.40 * sk.ramp(0.40, 0.5, fy))
    p, q = (U - 0.75) / 0.24, (V - 0.5) / 0.48
    d = np.hypot(p, q)
    b = np.clip(0.22 + 0.76 * np.exp(-((p + 0.05) ** 2 + (q - 0.10) ** 2) / 0.30) - 0.25 * sk.ramp(0.88, 1.0, d), 0, 1)
    k = np.where(U < 0.5, a, b)
    return np.stack([k, k, np.clip(k * 1.02, 0, 1)], -1).astype(np.float32)


def tail_picture(w=256, h=128):
    """the tail lamp's lens: upright ribs, two bulbs' glow, a clear band at its middle"""
    U, V = fk.grid_uv(w, h)
    rib = 0.80 + 0.20 * np.cos(U * 2 * math.pi * 34)
    row = 0.90 + 0.10 * np.cos(V * 2 * math.pi * 5)
    glow = 0.42 + 0.58 * np.maximum(np.exp(-(((U - 0.32) / 0.16) ** 2 + ((V - 0.5) / 0.34) ** 2)), np.exp(-(((U - 0.68) / 0.16) ** 2 + ((V - 0.5) / 0.34) ** 2)))
    k = rib * row * glow
    return np.clip(np.stack([0.72 * k + 0.05, 0.045 * k, 0.05 * k], -1), 0, 1).astype(np.float32)


# ------------------------------------------------------------------------------------------------ the screen

FOOT = B.space(B.SCREEN_BASE)
FOOT = FOOT + B.BODY.normal(FOOT) * 0.0012
MIDLINE = np.array([FOOT[0] * (0, 1, 1), (0, 1.012, 0.7360), (0, 1.038, 0.7010), (0, 1.065, 0.6580), (0, 1.092, 0.6090), (0, 1.119, 0.5530), (0, 1.145, 0.4920), (0, 1.1710, 0.4330)])
EDGE = np.array(FOOT[:-2:12].tolist() + FOOT[-1:].tolist() + [(0.194, 1.056, 0.600), (0.1985, 1.064, 0.540), (0.1970, 1.076, 0.470), (0.1880, 1.0890, 0.4150), (0.1760, 1.0985, 0.3800)])


def screen_grid(off=0.0, rows=26, cols=20):
    """the screen's left half: rows from its foot in front to its rear edge, columns from the middle to the side"""
    M = sk.resample(sk.through(MIDLINE, step=0.004), None, n=rows) if False else _even(sk.through(MIDLINE, step=0.003), rows)
    s = np.linspace(0, 1, rows)
    E = _even(sk.through(EDGE, step=0.003), 200)
    # rows meet the side where they are about square to the middle line: early rows run along the foot
    k = np.interp(s, [0, 0.10, 0.30, 0.55, 0.80, 1.0], [0, 0.22, 0.45, 0.66, 0.85, 1.0])
    e = np.stack([np.interp(k, np.linspace(0, 1, 200), E[:, j]) for j in range(3)], 1)
    n = B.BODY.normal(np.maximum(e, [0.004, 0, 0]))
    side = c.unit(n * (1 - sk.ramp(0.45, 0.70, k)[:, None]) + np.array([0.90, 0.42, 0.10]) * sk.ramp(0.45, 0.70, k)[:, None])
    way = c.unit(np.gradient(e, axis=0))
    t1 = c.unit(np.cross(way, side))
    t1 *= np.sign(((e - M) * t1).sum(1) + 1e-9)[:, None]
    L = np.linalg.norm(e - M, axis=1)[:, None]
    P1, P2 = M + X * L * 0.42, e - t1 * L * 0.36
    u = np.linspace(0, 1, cols)[None, :, None]
    P = M[:, None] * (1 - u) ** 3 + 3 * P1[:, None] * u * (1 - u) ** 2 + 3 * P2[:, None] * u * u * (1 - u) + e[:, None] * u ** 3
    return P


def _even(P, n):
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    return np.stack([np.interp(np.linspace(0, s[-1], n), s, P[:, j]) for j in range(3)], 1)


def screen_skin(rows=34, cols=24):
    """the hoops' surface on few control points: a pane of polycarbonate has no waves"""
    P = screen_grid(rows=60, cols=40)
    v, u = np.linspace(0, 1, 60), np.linspace(0, 1, 40)
    poly = lambda t, n: np.stack([np.cos(k * np.arccos(np.clip(2 * t - 1, -1, 1))) for k in range(n)], 1)
    even = lambda t, n: np.stack([np.cos(2 * k * np.arccos(np.clip(t, -1, 1))) for k in range(n)], 1)       # (across: the same on both sides)
    odd = lambda t, n: np.stack([np.cos((2 * k + 1) * np.arccos(np.clip(t, -1, 1))) for k in range(n)], 1)
    w = 1 + 6 * (u > 0.97)[None] + 1.5 * (v < 0.02)[:, None] + 1.5 * (v > 0.98)[:, None]
    out = []
    v2, u2 = np.linspace(0, 1, rows), np.linspace(0, 1, cols)
    for k in range(3):
        across = odd if k == 0 else even
        A = np.einsum('ia,jb->ijab', poly(v, 7), across(u, 4)).reshape(60 * 40, -1)
        W = w.reshape(-1, 1)
        co = np.linalg.lstsq(A * W, P[..., k].reshape(-1) * W[:, 0], rcond=None)[0]
        out.append((np.einsum('ia,jb->ijab', poly(v2, 7), across(u2, 4)).reshape(rows * cols, -1) @ co).reshape(rows, cols))
    Q = np.stack(out, -1)
    d = np.linalg.norm(Q[:, -1] - _even(np.asarray(P[:, -1]), rows), axis=1)
    print('PART screen: its edge lies off its line by up to %.1f mm' % (d.max() * 1000))
    return Q


def screen(soup):
    P = screen_skin()
    r, k = P.shape[:2]
    full = np.concatenate([P[:, :0:-1] * (-1, 1, 1), P], 1)
    m = full.shape[1]
    T = pk.grid_tris(r, m)
    V, N, T = pk.facet(full.reshape(-1, 3), T, 80)
    if (N[:, 2] + N[:, 1]).mean() < 0:
        N, T = -N, T[:, ::-1]
    soup.add('glass', (V, N, T), group='screen')
    soup.add('glass', (V - N * 0.0030, -N, T[:, ::-1]), group='screen_inner')
    # its polished edge, the gasket where it stands on the cowl, the screws
    rear = np.concatenate([P[-1][:0:-1] * (-1, 1, 1), P[-1]])
    free = int(round(0.55 * r))
    soup.add('plastic_gloss', pk.tube(rear - (0, 0.0014, 0), 0.0021, 6), group='screen_edge')
    soup.add('plastic_gloss', pk.tube(P[free:, -1] - (0, 0.0012, 0), 0.0021, 6), group='screen_edge', both=True)
    soup.add('rubber', pk.tube(np.concatenate([P[0], P[1:free + 1, -1]]) - (0, 0.0010, 0), 0.0024, 6), group='screen_edge', both=True)
    for i in (int(r * 0.24), int(r * 0.40), int(r * 0.53)):
        a = P[i, -2]
        n = c.unit(np.cross(P[i + 1, -2] - P[i - 1, -2], P[i, -1] - P[i, -3]))
        n = n if n @ X > 0 else -n
        soup.add('bolt_black', R.button(a + n * 0.0005, n, 0.0066, 0.0028, 14), group='screws', both=True)


# ------------------------------------------------------------------------------------------------ mirrors

def mirrors(soup):
    """satin black housings on short arms from the cowl's corners, the glass towards the rider"""
    # the glass' plane from its measured corners
    o1, o2, i2, i1 = (np.array(p) for p in ((0.4480, 1.1140, 0.5400), (0.4540, 1.0350, 0.5280), (0.3150, 1.0370, 0.5930), (0.3120, 1.1130, 0.5980)))
    mid = (o1 + o2 + i1 + i2) / 4
    w = c.unit(o1 + o2 - i1 - i2)
    n = c.unit(np.cross(w, Y))                                                  # towards the front or the rear
    n = n if n[2] > 0 else -n
    n = c.unit(n + (0, 0.05, 0))
    up = c.unit(np.cross(n, w))
    up = up if up[1] > 0 else -up
    M = np.stack([w, up, n])
    A, H = 0.0760, 0.0425

    def shape(q, grow=0.0):
        # the outline: a rounded box, higher outside than inside
        h = H * (1.0 + 0.10 * q[:, 0] / A)
        u, v = np.abs(q[:, 0]) / (A + grow), np.abs(q[:, 1]) / (h + grow)
        e = 3.6
        s = (u ** e + v ** e) ** (1 / e)
        return (s - 1) * H

    def housing(P):
        q = (P - mid) @ M.T
        t = np.clip((q[:, 2] + 0.006) / 0.066, 0, 1)
        k = np.sqrt(np.maximum(1 - t ** 2.6, 0.0004))                         # domed to the front, fuller below than above
        s = np.stack([q[:, 0] / (0.50 + 0.50 * k) + 0.010 * (1 - k), (q[:, 1] + 0.006 * (1 - k)) / (0.42 + 0.58 * k), q[:, 2]], 1)
        d = shape(s) * (0.42 + 0.58 * k)
        d = c.smax(d, -0.0065 - q[:, 2], 0.002)
        d = c.smax(d, q[:, 2] - 0.0590, 0.012)
        return c.smax(d, -np.maximum(shape(q) + 0.0060, q[:, 2] + 0.0040), 0.0015)         # (a shallow bed for the glass)

    way = c.Path([(0.1950, 1.0040, 0.6640), (0.2330, 1.0160, 0.6370), (0.2820, 1.0390, 0.6210), (0.3420, 1.0560, 0.6140)], up=(-0.30, 0.86, -0.35))

    def f(P):
        a = c.beam(P, way, [0.030, 0.082, 0.034, 0.030], [0.010, 0.019, 0.025, 0.027], 0.0085)
        return c.smin(housing(P), a, 0.010)

    c.cast(soup, 'mirror_shell', f, (0.17, 0.96, 0.49), (0.475, 1.15, 0.72), 0.0040, group='mirrors', both=True, name='mirror')
    g = np.linspace(0, 2 * math.pi, 65)[:-1]
    e = 2 / 3.6

    def outline(grow, back):
        v = np.stack([np.sign(np.cos(g)) * np.abs(np.cos(g)) ** e * (A + grow), np.sign(np.sin(g)) * np.abs(np.sin(g)) ** e * (H + grow) * (1 + 0.10 * np.cos(g))], 1)
        P = mid + v[:, :1] * w + v[:, 1:] * up - n * back
        return sk.through(np.concatenate([P, P[:1]]), step=0.005)[:-1]

    soup.add('mirror_shell', pk.tube(outline(-0.0024, 0.0072), 0.0038, 8, closed=True), both=True, group='mirrors')
    soup.add('mirror_glass', pk.polygon(outline(-0.0044, 0.0066), -n), both=True, group='mirrors')
    # where the housing turns on its arm: a rubber ring
    k = c.unit(np.array([0.060, 0.020, -0.008]))
    soup.add('rubber', pk.lathe([(0.0125, -0.0030), (0.0165, -0.0022), (0.0172, 0.0), (0.0165, 0.0022), (0.0125, 0.0030)], (0.3010, 1.0440, 0.6190), k, 18), both=True, group='mirrors')


# ------------------------------------------------------------------------------------------------ the cockpit

DASH = dict(at=np.array([0.0, 1.0050, 0.5920]), tilt=48.0, w=0.300, h=0.140)


def dash_frame():
    a = math.radians(DASH['tilt'])
    out = np.array([0.0, math.sin(a), -math.cos(a)])                            # towards the rider's eyes
    up = np.array([0.0, math.cos(a), math.sin(a)])
    return DASH['at'], -X, up, out                                              # (seen from the seat, −x is to the right)


# the four dials over the panel, as the picture has them: (middle, radius) in metres from the panel's middle
DIALS = [(-0.0440, 0.0040, 0.0480), (0.0540, 0.0020, 0.0480), (-0.1170, 0.0020, 0.0250), (0.1250, 0.0000, 0.0250)]


def dash(soup):
    at, rt, up, out = dash_frame()
    W, H = DASH['w'] / 2, DASH['h'] / 2
    M = np.stack([rt, up, out])

    def f(P):
        q = (P - at) @ M.T
        u, v, w = q[:, 0], q[:, 1], q[:, 2]
        body = 1e9 * np.ones(len(P))
        for x, y, r in DIALS:
            body = c.smin(body, np.hypot(u - x, v - y) - r - 0.010, 0.030)
        body = c.smin(body, c.flat2(u, v, [(-0.12, -0.030), (0.12, -0.030), (0.11, 0.050), (0.03, 0.062), (-0.03, 0.062), (-0.11, 0.050)]) - 0.004, 0.02)
        d = c.slab(body, w, -0.050, 0.0, 0.004)
        for x, y, r in DIALS:
            d = c.smax(d, -np.maximum(np.hypot(u - x, v - y) - r - 0.0045, -0.0075 - w), 0.0015)
        return d

    c.cast(soup, 'plastic', f, at - 0.19, at + 0.19, 0.0045, group='dash', name='dash', keep=None)
    for x, y, r in DIALS:
        c0 = at + rt * x + up * y - out * 0.0070
        n = 40
        a = np.arange(n) / n * 2 * math.pi
        P = c0 + (np.cos(a) * r)[:, None] * rt + (np.sin(a) * r)[:, None] * up
        q = pk.polygon(P, out)
        d = (q[0] - at)
        uv = np.stack([0.5 + d @ rt / DASH['w'], 0.5 + d @ up / DASH['h']], 1)
        soup.add('dial_face', q, uv, group='dash')
        soup.add('alloy_dark', pk.lathe([(r - 0.0012, -0.0004), (r - 0.0002, 0.0085), (r + 0.0014, 0.0098), (r + 0.0050, 0.0098), (r + 0.0072, 0.0086), (r + 0.0078, 0.0060)][::-1], c0, out, 44), group='dash')
        # the needle, at rest
        w0 = math.radians(-90 if r > 0.03 else 215)
        v = np.cos(w0) * rt + np.sin(w0) * up
        s = np.cross(out, v)
        tip = c0 + v * r * 0.86 + out * 0.0030
        tail_ = c0 - v * r * 0.18 + out * 0.0030
        Q = np.array([tail_ - s * 0.0014, tip - s * 0.0006, tip + s * 0.0006, tail_ + s * 0.0014])
        soup.add('needle', pk.polygon(Q, out), group='dash')
        soup.add('plastic', pk.lathe([(0.0062 if r > 0.03 else 0.004, 0.0), (0.0062 if r > 0.03 else 0.004, 0.0045), (0.0, 0.0050)], c0, out, 14), group='dash')
    # the ledge under the screen that hides the lamp's back and carries the dash
    P = screen_grid(rows=26, cols=20)
    rim = P[:, -1][3:14]
    rows = []
    for k, (lift, w) in enumerate(((-0.004, 0.985), (-0.030, 0.93), (-0.055, 0.86))):
        rows.append(rim * (w, 1, 1) + np.array([0, lift, -0.004 * k]))
    V = np.concatenate(rows)
    T = pk.grid_tris(3, len(rim))
    V, N, T = pk.facet(V, T, 60)
    if (N * (np.array([0, 1.1, 0.55]) - V)).sum() < 0:
        N, T = -N, T[:, ::-1]
    soup.add('plastic_matt', (V, N, T), both=True, group='dash')


def dial_picture(w=1024, h=480):
    """the instruments' faces: speed and engine speed, fuel and temperature, two small displays; our own drawing"""
    import car_common as CC
    U, V = fk.grid_uv(w, h)
    x, y = (U - 0.5) * DASH['w'], (V - 0.5) * DASH['h']
    a = np.full((h, w, 3), 0.018, np.float32)
    white, orange, red = np.array([0.88, 0.89, 0.86]), np.array([0.95, 0.36, 0.05]), np.array([0.80, 0.03, 0.03])
    px = w / DASH['w']

    def paint(k, col):
        nonlocal a
        k = np.clip(k, 0, 1)[..., None]
        a = a * (1 - k) + np.asarray(col, np.float32) * k

    def word(t, cx, cy, height, col, spacing=1.0):
        H = max(8, int(round(height * px * 1.3)))
        W_ = int(H * 0.95 * max(1, len(t)) + 8)
        m = CC.text_mask(t, W_, H, 0.77, spacing=spacing)
        i, j = int(round((cx / DASH['w'] + 0.5) * w - W_ / 2)), int(round((cy / DASH['h'] + 0.5) * h - H / 2))
        k = np.zeros((h, w), np.float32)
        j0, i0, j1, i1 = max(j, 0), max(i, 0), min(j + H, h), min(i + W_, w)
        k[j0:j1, i0:i1] = m[j0 - j:j1 - j, i0 - i:i1 - i]
        paint(k, col)

    def dial(d, first, turn_, n, minor, labels, red_from=None, label_r=0.70, size=0.0056, small=False):
        cx, cy, r = d
        q, w_ = np.hypot(x - cx, y - cy) / r, (first - np.degrees(np.arctan2(y - cy, x - cx))) % 360      # clockwise from the first mark
        paint(1 - sk.ramp(0.985, 1.0, q), (0.035, 0.036, 0.040))
        e = 0.55 / (r * px)
        paint((np.abs(q - 0.955) < 0.006) * (w_ <= turn_ + 1), white)
        if red_from is not None:
            paint(((q > 0.86) & (q < 0.955) & (w_ >= red_from * turn_ / n) & (w_ <= turn_)).astype(float) * 0.9, red)
        for step, inner, thick in ((turn_ / n / minor, 0.89, 0.010), (turn_ / n, 0.82, 0.020)):
            f = np.abs((w_ + step / 2) % step - step / 2) * math.pi / 180 * q
            paint(((q > inner) & (q < 0.955) & (w_ <= turn_ + 1)) * np.clip((thick - f) / e / 2 + 0.5, 0, 1), white)
        for k, t in enumerate(labels):
            if t:
                b = math.radians(first - turn_ * k / n)
                word(t, cx + math.cos(b) * r * label_r, cy + math.sin(b) * r * label_r, size, white)

    tacho, speed, fuel, temp = DIALS
    dial(tacho, -90, 312, 13, 2, [str(k) for k in range(14)], red_from=11, size=0.0062)
    dial(speed, -120, 300, 17, 2, [str(k * 20) if k % 2 == 0 else '' for k in range(18)], label_r=0.66, size=0.0052)
    dial(fuel, 215, 250, 4, 2, ['E', '', '', '', 'F'], label_r=0.62, size=0.0050)
    dial(temp, 215, 250, 4, 2, ['C', '', '', '', 'H'], label_r=0.62, size=0.0050, red_from=3.6)
    word('x1000 r/min', tacho[0], tacho[1] + 0.0150, 0.0026, orange)
    word('km/h', speed[0], speed[1] + 0.0150, 0.0032, orange)
    # the displays: amber glass with dark figures
    for cx, cy, t in ((speed[0], speed[1] - 0.0200, '012480'), (tacho[0] + 0.0100, tacho[1] - 0.0230, '10:42')):
        paint(((np.abs(x - cx) < 0.0135) & (np.abs(y - cy) < 0.0042)).astype(float), (0.62, 0.33, 0.06))
        word(t, cx, cy, 0.0052, (0.05, 0.03, 0.01))
    orm = np.stack([np.ones_like(U), np.full_like(U, 0.32), np.zeros_like(U)], -1).astype(np.float32)
    return np.clip(a, 0, 1).astype(np.float32), 0.32, 0.0, orm


def linings(soup):
    """the dark backs of the painted panels: what is seen through the screen, from the seat and through the gaps"""
    src = pk.Soup()
    BP_ = {'nose': BP.nose, 'flank': BP.flank, 'tail': BP.tail, 'guard': BP.guard}
    for f in BP_.values():
        f(src)
    for nd in ('body', 'steer'):
        # (without the rolled edges; far enough behind the paint for a coarse net)
        parts = [c.apart((i['P'], i['N'], i['T']))[0][0] for i in src.items if i['node'] == nd and i['mat'] in ('paint', 'livery_silver')]
        soup.add('plastic_matt', c.coarse([(P - N * 0.0050, -N, T[:, ::-1]) for P, N, T in parts], 3000 if nd == 'body' else 1100), node=nd, group='liner')
    # under the chin: a tray from one side's edge to the other's, back to the radiator
    chin = B.space(B.CHIN)
    chin = _even(chin, 20)
    n = 13
    u = np.linspace(-1, 1, n)
    rows = np.stack([np.stack([chin[k, 0] * u * 0.985, np.full(n, chin[k, 1] + 0.004) + 0.012 * (1 - u * u) * min(1, chin[k, 0] / 0.08), np.full(n, chin[k, 2] - 0.002)], 1) for k in range(len(chin))])
    back = np.stack([np.stack([0.200 * u, np.full(n, y), np.full(n, z)], 1) for y, z in ((0.655, 0.690), (0.690, 0.560), (0.715, 0.470))])
    V = np.concatenate([back[::-1], rows])
    P, N, T = pk.facet(V.reshape(-1, 3), pk.grid_tris(len(V), n), 60)
    if N[:, 1].mean() > 0:
        N, T = -N, T[:, ::-1]
    soup.add('plastic_matt', (P, N, T), group='liner')
    # the belly between the flanks' feet
    foot = _even(B.side(B.FOOT), 16)
    V = np.stack([np.stack([p[0] * u * 0.99, p[1] + 0.003 - 0.010 * (1 - u * u), np.full(n, p[2])], 1) for p in foot])
    P, N, T = pk.facet(V.reshape(-1, 3), pk.grid_tris(len(V), n), 60)
    if N[:, 1].mean() > 0:
        N, T = -N, T[:, ::-1]
    soup.add('plastic_matt', (P, N, T), group='liner')
    # the cockpit's inner sides: from the cowl's edge down to the frame
    rim = np.concatenate([B.space(B.MIRROR_FOOT)[6:], B.space(B.RIM), B.side(B.TOP[:8])])
    rim = _even(rim, 40)
    rows = [rim - (0.004, 0.003, 0), rim * (0.90, 1, 1) - (0.0, 0.035, 0.004), rim * (0.74, 1, 1) - (0, 0.085, 0.006), rim * (0.60, 1, 1) - (0, 0.150, 0.010)]
    P, N, T = pk.facet(np.concatenate(rows), pk.grid_tris(4, len(rim)), 60)
    if N[:, 1].mean() < 0:
        N, T = -N, T[:, ::-1]
    soup.add('plastic_matt', (P, N, T), both=True, group='liner')


def filler(soup):
    """the filler cap: a turned ring let into the tank, a flap over the lock"""
    b = B.TANK
    at = np.array([0.0, 0.970, 0.062])
    at = at + (b(at[None])[0] * -1) * b.normal(at[None])[0]
    n = b.normal(at[None])[0]
    n = c.unit(n * (0, 1, 1))
    up = c.unit(Z - n * (Z @ n))
    add = lambda m, p: soup.add(m, p, group='filler')
    add('alloy', pk.lathe([(0.0458, -0.004), (0.0458, 0.0010), (0.0446, 0.0022), (0.0385, 0.0030), (0.0372, 0.0022), (0.0368, 0.0008), (0.0340, 0.0006), (0.0332, 0.0020), (0.0318, 0.0032), (0.0180, 0.0040), (0.0, 0.0042)], at, n, 48, up=up))
    e1, e2, _ = pk.basis(n, up)
    for k in range(6):
        a = k * math.pi / 3 + 0.26
        add('bolt', R.button(at + (math.cos(a) * e1 + math.sin(a) * e2) * 0.0412 + n * 0.0024, n, 0.0036, 0.0018, 8))
    t = np.linspace(0, 2 * math.pi, 28, endpoint=False)
    q = np.stack([np.cos(t) * 0.0100, np.where(np.sin(t) > 0, np.sin(t) * 0.0100, np.sin(t) * 0.0200)], 1)
    place = lambda u, v, w: at + n * 0.0040 + u[:, None] * e1 + v[:, None] * e2 + w[:, None] * n
    add('alloy_dark', fk.prism(q, -0.001, 0.0022, place, r=0.0008, flat=False))


SCREWS = [(0.292, 0.585, 0.276), (0.306, 0.820, 0.536), (0.278, 0.708, 0.601), (0.222, 0.654, 0.712), (0.219, 0.349, 0.435), (0.114, 0.183, 0.418), (0.120, 0.163, 0.307), (0.186, 0.284, -0.153)]


def screws(soup):
    for p in SCREWS:
        q = K.nearest_on(B.BODY, p) if hasattr(K, 'nearest_on') else _onto(B.BODY, p)
        screw(soup, B.BODY, q, 0.0068, 0.0030, mat='bolt')
    for body, p in ((B.TAIL, (0.209, 0.798, -0.595)), (B.TAIL, (0.2130, 0.6050, -0.3300))):
        screw(soup, body, _onto(body, p), 0.0065, 0.0030, mat='bolt')
    n0 = len(soup.items)
    screw(soup, B.FLAP, _onto(B.FLAP, (0.154, 0.472, 0.7324)), 0.0068, 0.0030, mat='bolt')
    screw(soup, B.FLAP, _onto(B.FLAP, (0.1254, 0.3455, 0.7766)), 0.0060, 0.0028, mat='bolt')
    for i in soup.items[n0:]:
        i['node'] = 'steer'


def _onto(body, p):
    q = np.asarray(p, float)[None]
    for _ in range(6):
        q = q - body(q)[:, None] * body.normal(q)
    return q[0]


# ------------------------------------------------------------------------------------------------ lettering

# 隼 written with a brush, our own hand: strokes as middle lines with half widths, in a square 100 × 100 (y up)
KANJI = [
    [((40.0, 97.0), 1.2), ((33.0, 88.0), 3.6), ((24.0, 77.0), 3.4), ((12.0, 66.0), 2.4), ((1.0, 58.5), 0.4)],
    [((27.0, 80.0), 1.4), ((28.0, 70.0), 3.4), ((28.5, 57.0), 3.5), ((28.0, 45.0), 2.9), ((26.5, 37.0), 0.6)],
    [((60.0, 99.0), 0.8), ((57.5, 92.0), 3.4), ((52.0, 83.5), 2.6), ((48.5, 79.5), 0.6)],
    [((27.0, 78.0), 1.6), ((42.0, 80.0), 2.6), ((62.0, 82.5), 2.7), ((80.0, 85.5), 3.3), ((89.0, 86.5), 0.6)],
    [((30.0, 66.5), 1.2), ((45.0, 68.0), 2.3), ((62.0, 70.0), 2.4), ((77.0, 72.5), 2.9), ((84.0, 73.0), 0.6)],
    [((30.0, 55.0), 1.2), ((45.0, 56.3), 2.3), ((62.0, 58.0), 2.4), ((77.0, 60.2), 2.9), ((84.5, 60.8), 0.6)],
    [((23.0, 41.5), 1.0), ((42.0, 43.0), 2.8), ((64.0, 45.5), 2.9), ((86.0, 49.0), 3.8), ((98.0, 50.5), 0.5)],
    [((56.0, 84.0), 1.6), ((56.5, 72.0), 3.1), ((56.0, 58.0), 3.2), ((55.0, 44.0), 2.8)],
    [((3.0, 24.0), 0.8), ((22.0, 26.5), 3.6), ((48.0, 30.0), 3.3), ((74.0, 34.5), 4.3), ((92.0, 38.0), 3.6), ((100.0, 38.0), 0.4)],
    [((53.0, 40.0), 1.4), ((53.5, 30.0), 3.9), ((52.0, 17.0), 4.2), ((50.0, 6.0), 3.0), ((48.0, 0.0), 0.3)],
]


def brush(strokes, place, step=0.05, across=3):
    """strokes laid on a body: place(u, v) → (points, normals), u and v over the square 0 … 1"""
    P, N, T, b = [], [], [], 0
    for s in strokes:
        q = np.array([p for p, w in s], float) / 100
        w = np.array([w for p, w in s], float) / 100
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
        n = max(8, int(L[-1] / step * 1.6))
        t = np.linspace(0, L[-1], n)
        d = sk.through(q, step=0.004)
        ld = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(d, axis=0), axis=1))])
        m = np.stack([np.interp(t / L[-1], ld / ld[-1], d[:, k]) for k in range(2)], 1)
        ww = np.interp(t, L, w)
        ww = np.convolve(np.pad(ww, 1, mode='edge'), [0.2, 0.6, 0.2], 'valid')
        g = c.unit(np.gradient(m, axis=0))
        side = np.stack([-g[:, 1], g[:, 0]], 1)
        v = np.linspace(-1, 1, across)
        Q = (m[:, None] + side[:, None] * (ww[:, None] * v[None])[..., None]).reshape(-1, 2)
        p, nn = place(Q[:, 0], Q[:, 1])
        t_ = pk.grid_tris(n, across)
        P.append(p); N.append(nn); T.append(t_ + b); b += len(p)
    P, N, T = np.concatenate(P), np.concatenate(N), np.concatenate(T)
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    bad = (f * N[T[:, 0]]).sum(1) < 0
    T[bad] = T[bad][:, ::-1]
    return P, N, T


def on_side(body, z0, z1, y0, y1, side, lift=0.0007, slant=0.0, rise=0.0):
    """a place on a flank for a picture: u from its left to its right as one reads it, v upwards"""
    def place(u, v):
        w = u if side < 0 else 1 - u                                             # (on the bike's left the front is at the reader's left)
        zz = (z1 + (z0 - z1) * u) if side > 0 else (z0 + (z1 - z0) * u)
        yy = y0 + (y1 - y0) * v + rise * (u - 0.5)
        zz = zz + (-slant if side > 0 else slant) * (v - 0.5) * (y1 - y0)
        P = body.seen(zz, yy, 'x', 1, far=0.6, near=-0.02)
        N = body.normal(P)
        P = P + N * lift
        m = np.array([side, 1, 1])
        return P * m, N * m
    return place


def draped_text(soup, mat, word, body, a, b, height, side, lift=0.0008, shear=0.2, wide=1.0, fit=True, axis='x', step=0.006):
    """a word on a body from a to b (points on its left side, the way it reads there or on the right mirrored)"""
    a, b = np.asarray(a, float), np.asarray(b, float)
    if side < 0:
        a, b = b, a
    mid = (a + b) / 2
    e = c.unit(b - a)
    n0 = body.normal(_onto(body, mid)[None])[0]
    up = c.unit(np.cross(n0, e))
    up = up if up[1] > 0 else -up
    L = float(np.linalg.norm(b - a))
    flat = fk.letters(word, height, lambda u, v, h: np.stack([u, v, h], 1), 0.0, 0.0008, shear=shear, wide=wide, res=1)
    P, N, T = flat
    top = N[:, 2] > 0.5 if len(N) else np.zeros(0, bool)
    keep = (P[T][:, :, 2] > 0.0007).all(1)
    T = T[keep]
    u_, inv = np.unique(T, return_inverse=True)
    P, T = P[u_], inv.reshape(-1, 3)
    k = L / (P[:, 0].max() - P[:, 0].min()) if fit else 1.0
    P[:, 0] = (P[:, 0] - (P[:, 0].max() + P[:, 0].min()) / 2) * k
    # small enough triangles for the curved ground
    P2, T = _finer(P[:, :2], T, step * 3)
    Q = mid + P2[:, :1] * e + P2[:, 1:2] * up
    S = body.shoot(Q + n0 * 0.07, np.broadcast_to(-n0, Q.shape), 0.0, 0.20, steps=120)
    miss = np.isnan(S).any(1)
    if miss.any():
        print('LETTERS', word, 'miss the skin at', int(miss.sum()), 'of', len(miss), 'points')
        T = T[~miss[T].any(1)]
        S[miss] = mid
    nn = body.normal(S)
    S = S + nn * lift
    if side < 0:
        S, nn = S * (-1, 1, 1), nn * (-1, 1, 1)
    f = np.cross(S[T[:, 1]] - S[T[:, 0]], S[T[:, 2]] - S[T[:, 0]])
    bad = (f * nn[T[:, 0]]).sum(1) < 0
    T[bad] = T[bad][:, ::-1]
    soup.add(mat, (S, nn, T), None, group='letters')


def _finer(P, T, longest):
    """edges longer than `longest` halved until none is"""
    P, T = [tuple(p) for p in P], [tuple(t) for t in T]
    for _ in range(6):
        mids, out, any_ = {}, [], False
        def mid(i, j):
            k = (min(i, j), max(i, j))
            if k not in mids:
                mids[k] = len(P)
                P.append(((P[i][0] + P[j][0]) / 2, (P[i][1] + P[j][1]) / 2))
            return mids[k]
        long_ = lambda i, j: math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]) > longest
        for a, b, d in T:
            e = [long_(a, b), long_(b, d), long_(d, a)]
            if not any(e):
                out.append((a, b, d))
                continue
            any_ = True
            m = [mid(a, b) if e[0] else None, mid(b, d) if e[1] else None, mid(d, a) if e[2] else None]
            if all(e):
                out += [(a, m[0], m[2]), (m[0], b, m[1]), (m[2], m[1], d), (m[0], m[1], m[2])]
            elif sum(e) == 1:
                i = e.index(True)
                p, q, r = [(a, b, d), (b, d, a), (d, a, b)][i]
                out += [(p, m[i], r), (m[i], q, r)]
            else:
                i = e.index(False)                                               # the short side
                p, q, r = [(a, b, d), (b, d, a), (d, a, b)][i]
                x, y = m[(i + 1) % 3], m[(i + 2) % 3]
                out += [(p, q, x), (p, x, y), (y, x, r)]
        T = out
        if not any_:
            break
    return np.array(P, float), np.array(T, int)


def letters(soup):
    b = B.BODY
    for s in (1, -1):
        soup.add('logo2', brush(KANJI, on_side(b, 0.450, 0.672, 0.480, 0.722, s, slant=0.10, rise=0.012)), None, group='letters')
        draped_text(soup, 'logo3', 'Hayabusa', b, (0.27, 0.5060, 0.6250), (0.27, 0.5330, 0.4720), 0.0300, s, lift=0.0014, shear=0.28)
        draped_text(soup, 'logo2', 'SUZUKI', b, (0.24, 0.8060, 0.6560), (0.26, 0.8400, 0.5920), 0.0150, s, shear=0.0)
        draped_text(soup, 'logo2', 'SUZUKI', B.TANK, (0.1190, 0.8840, 0.2715), (0.1620, 0.9280, 0.0460), 0.0270, s, shear=0.0)
        draped_text(soup, 'logo2', 'GSX1300R', B.TAIL, (0.2480, 0.7780, -0.6310), (0.2650, 0.8270, -0.7930), 0.0230, s, shear=0.22)
    P, N, T = None, None, None

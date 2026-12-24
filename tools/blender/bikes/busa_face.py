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
BEAM = c.unit(np.array([0.0, 0.10, 1.0]))
BOWL_AT, BOWL_R = np.array([0.0, 0.8780, 0.7960]), 0.0600           # the reflector's opening
LENS_AT, LENS_R = np.array([0.0, 0.7930, 0.8640]), 0.0310           # the projector's


def lamp(soup):
    b = B.BODY
    chart = sk.Globe((0.0, 0.80, 0.42), 1, 0.45)
    line = B.space(B.LAMP)
    mid = lambda p, q: (BP.centre(p, q), pk.CUT)
    inner = sk.Poly(np.stack([line[:, 0], line[:, 1]], 1).tolist() + (np.stack([-line[::-1, 0], line[::-1, 1]], 1)).tolist())

    def proud(x, y, z):
        # the cover stands out of the paint, most of all over the projector
        d = -inner.sd(x, y, far=0.2)
        return B.ENVELOPE(x, y, z) - 0.0105 * B.bank(d, 0.030, 0.002) * np.interp(y, [0.72, 0.78, 0.88, 0.95], [1.0, 1.15, 0.75, 0.35])

    cover = sk.Body(proud)
    ln = fk.inset(b, line, 0.0013)
    ln = np.concatenate([[line[0] * (0, 1, 1)], ln[1:-1], [line[-1] * (0, 1, 1)]])
    ln = cover.shoot(*chart.rays(chart.uv(ln)), 0.0, 1.0)
    p = pk.panel(cover, chart, sk.chain((ln, raw_glass), mid(ln[-1], ln[0])), h=0.03, tol=0.0005, bend=2, lmax=0.022)
    soup.add('lamp_cover', (p.P, p.N, p.T), both=True, group='lamp_cover')
    # the mirrored back plate, well behind the cover; its rim runs forward to the paint
    back = fk.sunk(b, 0.0230)
    lb = back.shoot(*chart.rays(chart.uv(fk.inset(b, line, 0.004))), 0.0, 1.0)
    lb[0, 0] = lb[-1, 0] = 0

    def ring(at, r, n=60):
        a = np.linspace(-math.pi / 2, math.pi / 2, n)
        q = np.stack([np.cos(a) * r, at[1] + np.sin(a) * r, np.full(n, at[2])], 1)
        q = back.shoot(*chart.rays(chart.uv(q)), 0.0, 1.0)
        q[0, 0] = q[-1, 0] = 0
        return q

    up, low = ring(BOWL_AT, BOWL_R)[::-1], ring(LENS_AT, LENS_R + 0.004)[::-1]
    loop = sk.chain((lb, pk.raw(0.0, 0.0)), mid(lb[-1], low[-1]), (low[::-1], pk.raw(0.001, 0.004)), mid(low[0], up[-1]), (up[::-1], pk.raw(0.001, 0.006)), mid(up[0], lb[0]))
    q = pk.panel(back, chart, loop, h=0.03, tol=0.0006, bend=3, lmax=0.02)
    # (flutes: every place of the plate looks a little to its own side)
    soup.add('lamp_silver', (q.P, q.N, q.T), both=True, group='lamps')
    front = fk.inset(b, line, 0.0015)
    V = np.concatenate([front, lb])
    m = len(line)
    T = pk.grid_tris(2, m)
    e = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    c0 = np.array([0, 0.85, 0.80])
    if (e * (c0 - V[T].mean(1))).sum() < 0:
        T = T[:, ::-1]
    soup.add('lamp_black', pk.facet(V, T, 40), both=True, group='lamps')
    # the reflector: a deep bowl of flat mirrors round a bulb with its cap
    prof = [(BOWL_R * 1.02, 0.012), (BOWL_R * 0.98, 0.000), (BOWL_R * 0.86, -0.0150), (BOWL_R * 0.70, -0.0290), (BOWL_R * 0.52, -0.0390), (BOWL_R * 0.34, -0.0455), (BOWL_R * 0.18, -0.0480)]
    P, N, T, uv = fk.facets(prof, BOWL_AT, BEAM, 18)
    w = np.stack([uv[:, 0] * 0.5, uv[:, 1]], 1)
    soup.add('headlight', (P, N, T), w, group='lamps')
    soup.add('lamp_chrome', pk.lathe([(0.0125, -0.0500), (0.0125, -0.0260), (0.0112, -0.0225), (0.0070, -0.0205), (0.0, -0.0200)], BOWL_AT, BEAM, 18), group='lamps')
    # the projector: a glass ball in a ring, dark behind
    t = np.linspace(0, math.pi / 2, 8)
    dome = [(LENS_R * 0.90 * math.cos(a), -0.012 + 0.0170 * math.sin(a)) for a in t]
    P, N, T, uv = fk.turn(dome[::-1] if False else dome, LENS_AT, BEAM, 28, vs=1 - t / (math.pi / 2))
    P, N, T = K.wound(P, N, T)
    q = (P - LENS_AT)
    e1, e2, _ = pk.basis(BEAM, Y)
    soup.add('headlight', (P, N, T), np.stack([0.75 + (q @ e1) / LENS_R * 0.24, 0.5 + (q @ e2) / LENS_R * 0.48], 1), group='lamps')
    soup.add('lamp_chrome', pk.lathe([(LENS_R * 0.88, -0.0160), (LENS_R * 0.92, -0.0040), (LENS_R * 1.02, 0.0020), (LENS_R * 1.13, 0.0010), (LENS_R * 1.22, -0.0080)][::-1], LENS_AT, BEAM, 32), group='lamps')
    # the parking lamp at the foot
    foot = np.array([0.0, 0.7440, 0.8890])
    soup.add('lamp_chrome', pk.lathe([(0.0, 0.0030), (0.0080, 0.0010), (0.0110, -0.0040)][::-1], foot, BEAM, 14), group='lamps')


raw_glass = pk.raw(0.0010, 0.004, flat=True)


def lamp_pictures(n=256):
    """what lights up: the reflector (u: round it, 18 fields; v: from its rim inwards), the projector's ball"""
    U, V = fk.grid_uv(2 * n, n)
    f = (U * 2 * 18) % 1.0 - 0.5
    g = (V * 6) % 1.0 - 0.5
    cell = 1 - 0.50 * sk.ramp(0.42, 0.5, np.abs(f)) - 0.30 * sk.ramp(0.40, 0.5, np.abs(g)) * (1 - sk.ramp(0.42, 0.5, np.abs(f)))
    r = np.random.default_rng(4)
    tone = (0.62 + 0.38 * r.random((7, 37)))[np.minimum((V * 6).astype(int), 6), np.minimum((U * 36).astype(int), 36)]
    a = np.clip(cell * tone * (0.55 + 0.45 * V), 0, 1)
    x, y = (U - 0.75) / 0.24, (V - 0.5) / 0.48
    q = np.hypot(x, y)
    b = np.clip(0.20 + 0.75 * np.exp(-((x + 0.10) ** 2 + (y - 0.12) ** 2) / 0.28) - 0.25 * sk.ramp(0.86, 1.0, q), 0, 1)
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

MIDLINE = np.array([(0, 0.985, 0.7730), (0, 1.012, 0.7380), (0, 1.038, 0.7010), (0, 1.065, 0.6580), (0, 1.092, 0.6090), (0, 1.119, 0.5530), (0, 1.145, 0.4920), (0, 1.1710, 0.4330)])
EDGE = np.array(B.SCREEN_BASE + [(0.194, 1.056, 0.600), (0.1985, 1.064, 0.540), (0.1970, 1.076, 0.470), (0.1880, 1.0890, 0.4150), (0.1760, 1.0985, 0.3800)])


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


def screen(soup):
    P = screen_grid()
    r, k = P.shape[:2]
    full = np.concatenate([P[:, ::-1] * (-1, 1, 1), P[:, 1:]], 1)
    m = full.shape[1]
    T = pk.grid_tris(r, m)
    V, N, T = pk.facet(full.reshape(-1, 3), T, 80)
    if (N[:, 2] + N[:, 1]).mean() < 0:
        N, T = -N, T[:, ::-1]
    soup.add('glass', (V, N, T), group='screen')
    soup.add('glass', (V - N * 0.0030, -N, T[:, ::-1]), group='screen_inner')
    # its polished edge, the gasket where it stands on the cowl, the screws
    rear = np.concatenate([P[-1][::-1] * (-1, 1, 1), P[-1][1:]])
    sidel = P[14:, -1]
    for line, both in ((rear, False), (sidel, True)):
        nn = c.unit(np.cross(np.gradient(line, axis=0), X + 0.01))
        soup.add('plastic_gloss', pk.tube(line - (0, 0.0012, 0), 0.0022, 6), group='screen_edge', both=both)
    foot = B.space(B.SCREEN_BASE)
    soup.add('rubber', pk.tube(foot, 0.0022, 6), group='screen_edge', both=True)
    for i in (9, 13):
        a = P[i, -2]
        n = c.unit(np.cross(P[i + 1, -2] - P[i - 1, -2], P[i, -1] - P[i, -3]))
        n = n if n @ X > 0 else -n
        soup.add('bolt_black', R.button(a + n * 0.0005, n, 0.0070, 0.0030, 14), group='screws', both=True)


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
        t = np.clip((q[:, 2] + 0.006) / 0.064, 0, 1)
        k = np.sqrt(np.maximum(1 - t ** 2.2, 0.0004))                         # domed to the front
        s = np.stack([q[:, 0] / (0.45 + 0.55 * k) + 0.012 * (1 - k), q[:, 1] / (0.35 + 0.65 * k), q[:, 2]], 1)
        d = shape(s) * (0.35 + 0.65 * k)
        d = np.maximum(d, -0.0065 - q[:, 2])
        d = c.smax(d, q[:, 2] - 0.0575, 0.010)
        # open to the rear: a lip round the glass
        hole = np.maximum(shape(q) + 0.0045, -0.012 - q[:, 2])
        return np.maximum(d, -np.maximum(hole, q[:, 2] - 0.0005))

    foot, wrist = np.array([0.2170, 1.0100, 0.6420]), np.array([0.3180, 1.0500, 0.6120])

    def arm(P):
        way = c.Path([foot + (-0.010, -0.004, 0.010), (0.2450, 1.0230, 0.6330), (0.2850, 1.0400, 0.6200), wrist + (0.020, 0.004, 0.004)], up=(0, 1, 0))
        d = c.beam(P, way, [0.060, 0.038, 0.027, 0.028], [0.030, 0.026, 0.024, 0.026], 0.010)
        return d

    def f(P):
        a = arm(P)
        # the arm's joint: a step where housing and foot turn against each other
        cut_ = np.abs((P - np.array([0.2960, 1.0440, 0.6180])) @ c.unit(np.array([0.9, 0.36, -0.2]))) - 0.0008
        a = np.maximum(a, -np.maximum(cut_, -0.004 - a))
        return c.smin(housing(P), a, 0.008)

    c.cast(soup, 'mirror_shell', f, (0.18, 0.97, 0.49), (0.475, 1.15, 0.70), 0.0040, group='mirrors', both=True, name='mirror', keep=None)
    g = np.linspace(0, 2 * math.pi, 49)[:-1]
    e = 2 / 3.6
    ring = np.stack([np.sign(np.cos(g)) * np.abs(np.cos(g)) ** e * (A - 0.0042), np.sign(np.sin(g)) * np.abs(np.sin(g)) ** e * (H - 0.0042) * (1 + 0.10 * np.cos(g))], 1)
    P = mid + ring[:, :1] * w + ring[:, 1:] * up - n * 0.0010
    soup.add('mirror_glass', pk.polygon(P, -n), both=True, group='mirrors')
    # the foot's plate on the cowl, two screws
    soup.add('bolt', R.button((0.2350, 1.0180, 0.6180), (0.45, 0.60, -0.66), 0.0060, 0.0040, 12), both=True, group='mirrors')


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
            d = c.smax(d, -np.maximum(np.hypot(u - x, v - y) - r, -0.0075 - w), 0.0015)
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
        soup.add('alloy_dark', pk.lathe([(r - 0.0012, 0.0010), (r + 0.0002, 0.0085), (r + 0.0026, 0.0092), (r + 0.0040, 0.0075)][::-1], c0, out, 40), group='dash')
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
    rim = P[:, -1][3:20]
    rows = []
    for k, (lift, w) in enumerate(((-0.004, 0.985), (-0.030, 0.93), (-0.055, 0.86))):
        rows.append(rim * (w, 1, 1) + np.array([0, lift, -0.004 * k]))
    V = np.concatenate(rows)
    T = pk.grid_tris(3, len(rim))
    V, N, T = pk.facet(V, T, 60)
    if (N * (np.array([0, 1.1, 0.55]) - V)).sum() < 0:
        N, T = -N, T[:, ::-1]
    soup.add('plastic_matt', (V, N, T), both=True, group='dash')


def linings(soup):
    """the dark backs of the painted panels: what is seen through the screen, from the seat and through the gaps"""
    src = pk.Soup()
    BP_ = {'nose': BP.nose, 'flank': BP.flank, 'tail': BP.tail, 'guard': BP.guard}
    for f in BP_.values():
        f(src)
    for i in src.items:
        if i['mat'] in ('paint', 'livery_silver'):
            soup.items.append(dict(mat='plastic_matt', node=i['node'], group='liner', P=i['P'] - i['N'] * 0.0026, N=-i['N'], T=i['T'][:, ::-1], uv=None))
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
    screw(soup, B.GUARD, _onto(B.GUARD, (0.152, 0.469, 0.734)), 0.0068, 0.0030, mat='bolt')
    screw(soup, B.GUARD, _onto(B.GUARD, (0.140, 0.352, 0.770)), 0.0060, 0.0028, mat='bolt')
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
    S = body.shoot(Q + n0 * 0.05, np.broadcast_to(-n0, Q.shape), 0.0, 0.12)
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

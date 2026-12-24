"""
Pots, planters and what grows in them: turned pots, and leaves as cards from the picture's leaf cells (`leaf0` … by the
thing's look), bent and set at all angles, lit as one round body. A plant here is one that stands before Tokyo's houses:
azalea or box, geranium, spider plant, goldcrest, olive, broad glossy leaves, pansies, ivy.
"""
import math

import numpy as np

from thing_kit import CUT, LEAF, SHIFT, TINT, spot, smooth, turn, unit

CARD = CUT | LEAF | SHIFT


def card(g, foot, way, up, w, h, heart, body, bend=0.12, n=(2, 3), rect=(0, 0, 1, 1), dark=0.5, cell='leaf0'):
    """
    A card with the cell's foot at `foot`: `way` across it, `up` along it, bent backwards towards its tip. It takes the
    light as a part of the round `body` (half sizes) about `heart`, and the shade of what lies outside of it.
    """
    foot, way, up = np.asarray(foot, float), unit(way), unit(up)
    out = unit(np.cross(way, up))
    s, t = np.meshgrid(np.linspace(-0.5, 0.5, n[0] + 1), np.linspace(0, 1, n[1] + 1))
    P = foot + (s * w)[..., None] * way + (t * h)[..., None] * up - ((bend * h) * (t * t + 1.6 * s * s))[..., None] * out
    P = P[::-1]
    d = (P - heart) / body
    N = unit(unit(d) + np.array([0, 0.35, 0]))
    r = np.linalg.norm(d, axis=-1)
    O = dark + (1 - dark) * smooth(0.25, 1.05, r) * (0.75 + 0.25 * smooth(-0.8, 0.6, d[..., 1]))
    S, T = np.meshgrid(np.linspace(rect[0], rect[2], n[0] + 1), np.linspace(rect[1], rect[3], n[1] + 1))
    g.grid(P, cell, CARD, N=N, uv=spot(cell, S, T), two=True, open_=O)


def bush(g, L, y0, r, h, seed, n=(9, 5, 3), spread=0.55, wide=1.0, cell='leaf0'):
    """a round plant on its stem: cards all round, the inner ones upright, the outer ones leaning out"""
    q = np.random.default_rng(seed)
    heart, body = np.array([0, y0 + 0.42 * h, 0]), np.array([r, 0.62 * h, r])
    m = n[L]
    for k in range(m):
        a = math.pi * (k / m) * (2 if k >= (3 if L == 0 else m) else 1) + q.uniform(-0.2, 0.2)
        inner = k < (3 if L == 0 else 2 if L == 1 else 3)
        way = np.array([math.cos(a), 0, -math.sin(a)])
        out = np.array([math.sin(a), 0, math.cos(a)])
        lean = 0.06 if inner else spread * q.uniform(0.75, 1.2)
        up = np.array([0, math.cos(lean), 0]) + out * math.sin(lean)
        size = (2.05 * r * wide, h) if inner else (1.5 * r * wide, h * q.uniform(0.72, 0.9))
        foot = (np.zeros(3) if inner else out * r * 0.10) + [0, y0 - 0.02 * h, 0]
        # (as often mirrored as not)
        rect = (0, 0, 1, 1) if q.random() < 0.5 else (1, 0, 0, 1)
        card(g, foot, way, up, *size, heart, body, bend=0.05 if inner else 0.16, n=((2, 3), (1, 2), (1, 1))[L], rect=rect, dark=0.42 if inner else 0.5, cell=cell)
    if L == 0:
        # one laid nearly flat over it: seen from above a plant has no hole in its middle
        card(g, (0, y0 + 0.62 * h, -0.62 * r), (1, 0, 0), (0, 0.22, 1), 1.7 * r * wide, 1.35 * r, heart, body, bend=0.18, n=(2, 2), rect=(0, 0, 1, 0.8), dark=0.7, cell=cell)


# ---- pots: turned, their soil a hand below the rim
def soil(g, L, r, y, seg):
    if L < 2:
        g.fan([(r * math.sin(a), y, r * math.cos(a)) for a in np.linspace(0, 2 * math.pi, seg, endpoint=False)], (0, 1, 0), 'soil', open_=0.7)


def pot_clay(g, L):
    """a clay pot of 8 go (⌀ 24 cm) and up, on its saucer"""
    seg = (24, 12, 6)[L]
    prof = [(0.098, 0.018), (0.126, 0.200), (0.128, 0.202), (0.142, 0.203), (0.146, 0.210), (0.147, 0.246), (0.143, 0.251), (0.134, 0.250), (0.128, 0.205)] if L == 0 else [(0.098, 0.018), (0.127, 0.202), (0.146, 0.206), (0.146, 0.250), (0.130, 0.250), (0.126, 0.21)] if L == 1 else [(0.10, 0.0), (0.145, 0.25)]
    g.lathe(prof, seg, 'terra', sharp=42)
    if L < 2:
        g.lathe([(0.118, 0.0), (0.140, 0.004), (0.150, 0.030), (0.146, 0.032), (0.136, 0.012), (0.098, 0.012)], seg, 'terra', sharp=42, down=(0.3, 0.6))
    soil(g, L, 0.128, 0.215, seg)


def pot_glazed(g, L):
    """a glazed one, round-bellied, its rim turned out"""
    seg = (26, 13, 6)[L]
    prof = [(0.090, 0.0), (0.096, 0.004), (0.100, 0.016), (0.128, 0.060), (0.148, 0.120), (0.152, 0.170), (0.147, 0.212), (0.150, 0.226), (0.162, 0.234), (0.163, 0.242), (0.156, 0.246), (0.140, 0.240), (0.136, 0.205)] if L == 0 else [(0.094, 0.0), (0.130, 0.062), (0.151, 0.14), (0.147, 0.214), (0.163, 0.238), (0.140, 0.242), (0.136, 0.205)] if L == 1 else [(0.10, 0.0), (0.150, 0.12), (0.158, 0.24)]
    g.lathe(prof, seg, 'glaze', TINT, sharp=50)
    soil(g, L, 0.138, 0.212, seg)


def pot_plastic(g, L):
    """a square one of plastic"""
    n = (4, 2, 1)[L]
    def loop(w, y):
        c = 0.028 if L < 2 else 0.0
        pts = []
        for sx, sz, q0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
            for q in (np.radians(np.linspace(q0, q0 + 90, n + 1)) if L < 2 else [0]):
                pts.append((sx * (w - c) + (c * math.cos(q) if L < 2 else 0), y, sz * (w - c) + (c * math.sin(q) if L < 2 else 0)))
        return np.array(pts + pts[:1])
    rows = [(0.128, 0.215), (0.134, 0.250), (0.144, 0.252), (0.146, 0.246), (0.145, 0.222), (0.136, 0.218), (0.108, 0.0)] if L == 0 else [(0.128, 0.215), (0.134, 0.250), (0.146, 0.25), (0.144, 0.22), (0.108, 0.0)] if L == 1 else [(0.146, 0.25), (0.108, 0.0)]
    P = np.array([loop(*r) for r in rows])[:, ::-1]
    # (a rim, a wall: hard edges between the rows, soft corners round it)
    for j in range(len(rows) - 1):
        g.grid(P[j:j + 2], 'white', TINT, rect=(0, j / len(rows), 1, (j + 1) / len(rows)))
    if L < 2:
        g.fan(loop(0.130, 0.214)[:-1][::-1], (0, 1, 0), 'soil', open_=0.7)


def tub(g, L):
    """a big pot for a shrub, ⌀ 0.40 × 0.36 m"""
    seg = (28, 14, 7)[L]
    prof = [(0.130, 0.0), (0.136, 0.005), (0.172, 0.235), (0.180, 0.305), (0.196, 0.310), (0.200, 0.318), (0.200, 0.352), (0.194, 0.358), (0.180, 0.356), (0.174, 0.300)] if L == 0 else [(0.134, 0.0), (0.180, 0.308), (0.200, 0.314), (0.198, 0.356), (0.180, 0.356), (0.174, 0.30)] if L == 1 else [(0.134, 0.0), (0.198, 0.35)]
    g.lathe(prof, seg, 'glaze', TINT, sharp=42)
    soil(g, L, 0.176, 0.312, seg)


def plant_low(g, L):
    """what grows in a pot: from the rim (25 cm) to 62 cm"""
    bush(g, L, 0.215, 0.185, 0.41, 11)


def plant_ivy(g, L):
    """ivy: a tuft, and strands that hang over the rim (the cell's head is the rim)"""
    m = (7, 5, 3)[L]
    heart, body = np.array([0, 0.18, 0]), np.array([0.2, 0.24, 0.2])
    for k in range(m):
        a = 2 * math.pi * k / m + 0.3 * math.sin(k * 2.7)
        out, way = np.array([math.sin(a), 0, math.cos(a)]), np.array([math.cos(a), 0, -math.sin(a)])
        # out over the rim, then down: three rows
        w = 0.19
        rows = [(out * 0.03 + [0, 0.315, 0]), (out * 0.135 + [0, 0.300, 0]), (out * 0.176 + [0, 0.215, 0]), (out * 0.180 + [0, 0.045 + 0.03 * math.sin(k * 1.9), 0])]
        P = np.array([[r - way * w / 2, r + way * w / 2] for r in rows])
        s, t = np.meshgrid([0, 1] if k % 2 else [1, 0], [0.0, 0.18, 0.42, 1.0])
        N = np.broadcast_to(unit(out + [0, 0.5, 0]), P.shape)
        g.grid(P, 'leaf0', CARD, N=N, uv=spot('leaf0', s, t), two=True, open_=np.array([[0.9, 0.9], [1, 1], [0.9, 0.9], [0.65, 0.65]]))
    # the tuft: the strands' heads laid over each other
    for k in range((3, 1, 0)[L]):
        a = k * 1.05 + 0.4
        card(g, (0.13 * math.sin(a), 0.262, 0.13 * math.cos(a)), (math.cos(a), 0, -math.sin(a)), (-math.sin(a), 0.42, -math.cos(a)), 0.27, 0.28, heart, body, bend=0.1, n=(1, 2), rect=(0, 0.6, 1, 0), dark=0.8)


def planter(g, L):
    """a trough of plastic, 650 × 240 × 205 mm"""
    w, h, d = 0.325, 0.205, 0.12
    b = (0.012, 0, 0)[L]
    def half(k):
        return [(-w * k[0], k[1], d * k[2]), (w * k[0], k[1], d * k[2])]
    # drawn in towards its foot
    lo, hi = (0.93, 0.0, 0.84), (0.985, h, 0.965)
    c = lambda k: [np.array(p) for p in ((-w * k[0], k[1], d * k[2]), (w * k[0], k[1], d * k[2]), (w * k[0], k[1], -d * k[2]), (-w * k[0], k[1], -d * k[2]))]
    A, B = c(hi), c(lo)
    for i, wide in ((0, 1), (1, 0), (2, 1), (3, 0)):
        j = (i + 1) % 4
        g.quad(A[i], B[i], B[j], A[j], 'white', TINT, rect=(0, 0, 1, 0.8) if wide else (0, 0, 0.4, 0.8))
    g.box((0, h - 0.012, 0), (2 * w, 0.026, 2 * d), 'white', TINT, bevel=(0.006, 0, 0)[L], rect=(0, 0.8, 1, 0.95), skip=('top',) if L < 2 else ())
    if L < 2:
        # the rim from above and the soil inside it
        o, i_ = c((0.982, h + 0.001, 0.95)), c((0.935, h + 0.001, 0.835))
        for k in range(4):
            j = (k + 1) % 4
            g.quad(i_[k], o[k], o[j], i_[j], 'white', TINT, rect=(0, 0.8, 1, 0.9), N=(0, 1, 0))
        s = c((0.935, h - 0.03, 0.835))
        for k in range(4):
            j = (k + 1) % 4
            g.quad(i_[j], s[j], s[k], i_[k], 'white', TINT, rect=(0, 0.8, 1, 0.9), open_=0.6)
        g.quad(s[3], s[0], s[1], s[2], 'soil', N=(0, 1, 0), open_=0.6)
    if L == 0:
        for s_ in (1, -1):
            g.box((s_ * 0.20, 0.10, 0), (0.012, 0.17, 2 * d * 0.955), 'white', TINT, bevel=0.003, rect=(0.1, 0.1, 0.2, 0.8), skip=('top',))


def plant_row(g, L):
    """three plants side by side in a trough"""
    for k, x in enumerate((-0.205, 0.0, 0.205)):
        with g.at((x, 0, 0), turn(0, k * 1.1)):
            bush(g, L, 0.180, 0.125, 0.235, 20 + k, n=(7, 4, 2), spread=0.7)


def shrub(g, L):
    """a shrub in a tub, up to 1.45 m: a thin stem, then its crown"""
    q = np.random.default_rng(8)
    y0, top = 0.31, 1.45
    if L < 2:
        g.tube([(0.0, y0 - 0.01, 0.0), (0.012, 0.52, 0.006), (0.0, 0.80, -0.01), (0.008, 1.05, 0.0)], (0.0135, 0.012, 0.009, 0.005), (7, 4)[L], 'wood')
    heart, body = np.array([0, 0.93, 0]), np.array([0.25, 0.56, 0.25])
    rows = ((0.42, 0.62, 5, 0.20, 0.46), (0.68, 0.58, 5, 0.18, 0.44), (0.90, 0.55, 4, 0.10, 0.40)) if L == 0 else ((0.44, 0.66, 3, 0.18, 0.48), (0.80, 0.65, 3, 0.10, 0.44)) if L == 1 else ((0.42, 1.03, 3, 0.03, 0.50),)
    for r, (y, h, m, lean, w) in enumerate(rows):
        for k in range(m):
            a = 2 * math.pi * (k + 0.37 * r) / m + q.uniform(-0.15, 0.15)
            out = np.array([math.sin(a), 0, math.cos(a)])
            way = np.array([math.cos(a), 0, -math.sin(a)])
            up = np.array([0, math.cos(lean * 1.6), 0]) + out * math.sin(lean * 1.6)
            card(g, out * 0.015 + [0, y, 0], way, up, w, min(h, top - y), heart, body, bend=0.07, n=((2, 3), (1, 2), (1, 1))[L], rect=(0, 0, 1, 1) if k % 2 else (1, 0, 0, 1), dark=0.42)

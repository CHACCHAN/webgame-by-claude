"""The remodelled Hayabusa's painted panels and the parts set into them: cut out of busa_body's surfaces along their real lines."""
import math

import numpy as np

import busa_body as B
import fitkit as fk
import panelkit as pk
import skinkit as K
import surfkit as sk
from bikeparts import Ringed, Tilted, screw, split_tones
from panelkit import CUT, Edge, raw

MID = np.array([1.0, 0, 0])


def centre(a, b, n=40):
    """a straight guide on the plane of symmetry"""
    t = np.linspace(0, 1, n)[:, None]
    P = np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t
    P[:, 0] = 0
    return P


def crossed(line, *others, near=0.004):
    """a line cut where other lines cross it: runs that share their ends, so that the panel's outline has a corner there"""
    at = []
    for o in others:
        d = np.linalg.norm(line[:, None] - o[None], axis=2).min(1)
        i = int(d.argmin())
        if d[i] < near and 2 < i < len(line) - 3:
            at.append(i)
    at = [0, *sorted(set(at)), len(line) - 1]
    return [line[a:b + 1] for a, b in zip(at, at[1:])]


RIM_OUT = -0.0045


def ring_with(q):
    """a closed line over (z, y) and its inward normals"""
    q = np.array(q)
    t = np.roll(q, -1, 0) - np.roll(q, 1, 0)
    n = np.stack([-t[:, 1], t[:, 0]], 1) / np.linalg.norm(t, axis=1, keepdims=True)
    return q, n if B.OVAL_P.sd(*(q + n * 0.004)[:1].T, far=0.25)[0] < 0 else -n


def sunk_in(z, y, lift=0.0):
    """a place of the recess: the cowl's own skin there, moved in towards the bike's middle (as one sees it from the side, nothing overhangs)"""
    S = B.BODY.seen(z, y, 'x', 1, far=0.6, near=-0.02)
    return S - np.array([1.0, 0, 0]) * ((B.bowl(0 * z, y, z) - lift) / np.maximum(B.BODY.normal(S)[:, 0], 0.45))[:, None]


def rings(q, n, depths, middle, steps, lift=0.0):
    """rows round a closed line: first at depths inside of it, then drawn together onto a middle line (its two ends)"""
    rows = [q + n * d for d in depths]
    a, b = (np.asarray(m, float) for m in middle)
    e = b - a
    last = rows[-1]
    t = np.clip((last - a) @ e / (e @ e), 0.0, 1.0)
    m = a + t[:, None] * e
    rows += [last * (1 - k) + m * k for k in steps]
    R_ = np.stack(rows)
    r, c = R_.shape[:2]
    P = sunk_in(R_[..., 0].ravel(), R_[..., 1].ravel(), lift).reshape(r, c, 3)
    du = np.roll(P, -1, 1) - np.roll(P, 1, 1)
    dv = np.gradient(P, axis=0)
    N = np.cross(du, dv)
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-12)
    # (at the middle line the rows run together: the normal of the row before)
    N[-1] = N[-2]
    if N[..., 0].mean() < 0:
        N = -N
    i = np.arange(c)
    j = np.roll(i, -1)
    T = np.concatenate([np.concatenate([np.stack([k * c + i, k * c + j, (k + 1) * c + j], 1), np.stack([k * c + i, (k + 1) * c + j, (k + 1) * c + i], 1)]) for k in range(r - 1)])
    P, N = P.reshape(-1, 3), N.reshape(-1, 3)
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    keep = np.linalg.norm(f, axis=1) > 1e-10
    T, f = T[keep], f[keep]
    bad = (f * N[T].sum(1)).sum(1) < 0
    T[bad] = T[bad][:, ::-1]
    return P, N, T, c


def recess(soup, q, n):
    """the recess in the cowl: a rolled rim, a trough from the chin back to the intake's mesh, the indicator's seat"""
    depths = (RIM_OUT, -0.0030, -0.0015, 0.0, 0.0013, 0.0026, 0.0042, 0.0062, 0.0088, 0.0118)
    P, N, T, c = rings(q, n, depths, ((0.872, 0.721), (0.704, 0.838)), (0.16, 0.34, 0.52, 0.70, 0.86, 1.0))
    b = B.BODY
    N[:c] = b.normal(P[:c])
    band = T.min(1) // c
    m = np.arange(len(T))
    # the second colour ends on the rim
    z, y = (q + n * -0.003).T
    s = silver(np.stack([0 * z, y, z], 1))
    who = np.where(band < 3, s[T.min(1) % c], False)
    seam = lambda P: np.stack([np.ones(len(P)), np.full(len(P), pk.seam_v(np.array([1.0]))[0])], 1)
    for mat, k in (('paint', ~who), ('livery_silver', who)):
        if k.any():
            u, inv = np.unique(T[k], return_inverse=True)
            soup.add(mat, (P[u], N[u], inv.reshape(-1, 3)), seam(P[u]), both=True, group='nose')
    print('PART recess', len(T), 'triangles')
    # the mesh across the way in
    w = B.dense(B.INTAKE, 0.004)
    t = np.roll(w, -1, 0) - np.roll(w, 1, 0)
    k = np.stack([-t[:, 1], t[:, 0]], 1) / np.linalg.norm(t, axis=1, keepdims=True)
    P, N, T, c = rings(w, k * 0, (0.0,), ((0.795, 0.752), (0.772, 0.815)), (0.35, 0.7, 1.0), lift=0.0030)
    K.put(soup, 'mesh', (P, N, T, np.stack([(P[:, 0] - P[:, 0].min()) / 0.088, (P[:, 1] - 0.735) / 0.094], 1)), 'intake')


def nose(soup):
    """the cowl round the lamp up to the screen and back to the first shut line"""
    b = B.BODY
    chart = sk.Globe((0.0, 0.80, 0.42), 1, 0.45)
    base, foot, rim, chin, brow, lamp = (B.space(getattr(B, n)) for n in ('SCREEN_BASE', 'MIRROR_FOOT', 'RIM', 'CHIN', 'LAMP_TOP', 'LAMP_SIDE'))
    shut = B.side(B.SHUT)
    under_screen = raw(0.0015, 0.005, flat=True)
    lens = Edge(gap=0.0012, depth=0.006)
    tones = [B.side(l) for l in (B.TONE_NOSE, B.TONE_CHIN, B.TONE_WEDGE)]
    each = lambda line, edge: [(l, edge) for l in crossed(line, *tones)]
    loop = sk.chain((base, under_screen), (foot, B.ROLL), *each(rim, B.ROLL), *each(shut, B.JOINT), *each(chin, B.ROLL), (centre(chin[-1], lamp[-1]), CUT), (lamp[::-1], lens), (brow[::-1], lens), (centre(brow[0], base[0]), CUT))
    fold = B.fold_line()
    # one moulding with the recess round the indicator: the cowl ends just outside of its rolled rim, where the recess' own net begins
    rim_ = ring_with(B.oval_ring(0.0))
    out_ = np.array([rim_[0][i] + rim_[1][i] * RIM_OUT for i in range(len(rim_[0]))])
    meet = b.seen(out_[:, 0], out_[:, 1], 'x', 1, far=0.6, near=-0.02)
    p = pk.panel(b, chart, loop, holes=[[(np.concatenate([meet, meet[:1]]), CUT)]],
                 creases=[(fold, (-0.018, -0.0105, -0.0062, -0.0030, 0.0, 0.0030, 0.0062, 0.0105, 0.019, 0.036)), *[(t, (0.0,)) for t in tones]], h=0.05, tol=0.0005, bend=1.6, lmax=0.03)
    split_tones(soup, p, silver, 'nose')
    recess(soup, *rim_)
    c2 = sk.Flat('x', 1, 0.6, 0.6)
    # the indicator: a tall lens as far out as the cowl beside it
    face = fk.sunk(b, 0.0045)
    ln = B.side(B.dense(B.LENS, 0.002), face, smooth=False)
    i = pk.panel(face, c2, [(np.concatenate([ln, ln[:1]]), raw(0.0022, 0.013))], h=0.02, tol=0.0004, bend=2.5, lmax=0.015)
    y0, y1, z0, z1 = 0.722, 0.850, 0.700, 0.796
    K.put(soup, 'lens_turn', (i.P, i.N, i.T, np.stack([(i.P[:, 2] - z0) / (z1 - z0), (i.P[:, 1] - y0) / (y1 - y0)], 1)), 'indicator')


RIM_TONE = 0.0006                 # how far inside the recess' rim its colour begins
WEDGE = sk.Poly(np.concatenate([sk.through(np.array(B.TONE_WEDGE), step=0.003), np.array([(0.70, 0.50), (0.80, 0.55), (0.80, 0.62)])]))
_field = np.concatenate([sk.through(np.array(B.TONE_FIELD), step=0.003), [(z, B.SCOOP_TOP(z) - 0.012) for z in np.linspace(0.345, 0.452, 12)], [(B.SCOOP_EDGE(y) - 0.010, y) for y in np.linspace(0.65, 0.572, 9)],
                         sk.through(np.array(B.TONE_CRESCENT), step=0.003), np.array([(-0.20, 0.50), (-0.20, 0.80), (0.268, 0.80)])])
FIELD = sk.Poly(_field)


def silver(P):
    """which places of the nose and the flank have the second colour"""
    z, y = P[:, 2], P[:, 1]
    # everything behind the line cockpit → recess → chin, but the blade and the field round the intake
    line = np.concatenate([[(0.560, 0.95)], sk.through(np.array(B.TONE_NOSE), step=0.004), [(0.735, 0.785), (0.775, 0.750)], sk.through(np.array(B.TONE_CHIN), step=0.004), [(0.82, 0.55), (0.30, 0.0), (-0.40, 0.0), (-0.40, 0.95)]])
    back = sk.inside(line, np.stack([z, y], 1))
    return back & (WEDGE.sd(z, y) > 0) & (FIELD.sd(z, y) > 0) & (B.OVAL_P.sd(z, y, far=0.25) > -RIM_TONE)


def flank(soup):
    """the side cowls from the shut line back, with the air's way out, one a side: the left one has the generator's cover in it"""
    chart = sk.Flat('x', 1, 0.6, 0.62)
    b = B.BODY
    top, rear, foot, arch = (B.side(getattr(B, n)) for n in ('TOP', 'REAR', 'FOOT', 'ARCH'))
    shut = B.side(B.SHUT)
    edge = np.array([(B.SCOOP_EDGE(y), y) for y in np.linspace(0.4035, 0.668, 60)])
    over = np.array([(z, B.SCOOP_TOP(z) + 0.0005) for z in np.linspace(0.462, 0.335, 40)])
    for s in (1, -1):
        tones = [B.side(l) for l in (B.TONE_WEDGE, B.TONE_FIELD, B.TONE_CRESCENT)]
        each = lambda line, edge: [(l, edge) for l in crossed(line, *tones)]
        loop = sk.chain(*each(shut[::-1], B.JOINT), *each(top, B.ROLL), *each(rear, B.ROLL), (foot, B.ROLL), *each(arch, B.ROLL))
        holes, pockets = [], []
        # the intake behind the wheel: an edge that stands proud, the skin behind it sunk under it
        for body, e, o, low, z_back, name in ((B.SCOOP, edge, over, B.SCOOP_LOW, lambda y: 0 * y + 0.075, 'scoop'),
                                              (B.EXIT[s], np.array([(B.EXIT_EDGE(y), y) for y in np.linspace(0.217, 0.406, 40)]), np.array([(z, B.EXIT_TOP(z) + 0.0005) for z in np.linspace(0.294, 0.262, 14)]), B.EXIT_LOW, B.EXIT_Z[s], 'exit')):
            r = 0.010
            a, c = e[0], o[-1]                                                     # low corner, the end of the overhang
            y_up = B.SCOOP_TOP if name == 'scoop' else B.EXIT_TOP
            back_ = lambda y: float(z_back(np.array(y))) - 0.0015
            z_low, z_up = back_(low(back_(0.3)) - r), back_(y_up(back_(0.4)) + r)
            zs = np.linspace(a[0] - 0.002, z_low, 60)
            under_ = np.stack([zs, low(zs) - r * np.clip((a[0] - zs) / 0.015, 0.15, 1)], 1)                 # seamless: just under the crest, behind the hollow, over it
            zr = np.linspace(z_up, c[0] - 0.002, 50)
            up_ = np.stack([zr, y_up(zr) + r * np.clip((c[0] - zr) / 0.015, 0.15, 1)], 1)
            yb = np.linspace(under_[-1, 1], up_[0, 1], 40)[1:-1]
            ln = sk.resample(np.concatenate([[a], under_, np.stack([z_back(yb) - 0.0015, yb], 1), up_, [c]]), 0.004)
            hole = [*[(l, raw(0.0022, 0.016)) for l in crossed(B.side(np.concatenate([e, o[1:]]), smooth=False), *(tones if name == 'scoop' else ()))], (B.side(ln[::-1], smooth=False), CUT)]
            holes.append(hole)
            pockets.append((body, e, o, ln, low, name))
        if s > 0:
            holes.append([(lambda q: (np.concatenate([q, q[:1]]), raw(0.003, 0.014)))(B.side(oval_cover(), smooth=False))])
        p = pk.panel(b, chart, loop, holes=holes, creases=[(t, (0.0,)) for t in tones], h=0.05, tol=0.0005, bend=1.6, lmax=0.035)
        split_tones(soup, p, silver, 'flank', mirror=s < 0)
        for body, e, o, ln, low, name in pockets:
            # its front end lies hidden behind the edge: as far on as it is well under the skin there
            hid = np.concatenate([e, o[1:]])
            t = np.gradient(hid, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
            n = np.stack([t[:, 1], -t[:, 0]], 1)                                  # ahead of the edge, over the overhang
            n *= np.sign(n[len(n) // 3] @ np.array([1.0, 0.3]))
            deep = B.scoop if name == 'scoop' else B.exit_(B.EXIT_Z[s])
            w = np.zeros((len(hid), 1))
            going = np.ones(len(hid), bool)
            for k in np.linspace(0.002, 0.030 if name == 'scoop' else 0.022, 15):
                q = hid + n * k
                going &= deep(0.25, q[:, 1], q[:, 0]) > 0.0035
                w[going] = k
            w = np.minimum(w, np.minimum(np.linspace(0, 1, len(hid)), np.linspace(1, 0, len(hid)))[:, None] * 0.15)
            w = np.minimum.reduce([np.roll(w, j, 0) + abs(j) * 0.0012 for j in range(-9, 10)])
            front = B.side(hid + n * w, body, smooth=False)
            crest = np.array([(z, low(z)) for z in np.linspace(ln[:, 0].min() + 0.006, e[0][0] - 0.002, 60)])
            cr = B.side(crest, body, smooth=False)
            q = pk.panel(body, chart, [(front, CUT), (B.side(ln[::-1], body, smooth=False), CUT)], creases=[(cr, (-0.004, 0.0, 0.004, 0.012))], h=0.035, tol=0.0005, bend=1.6, lmax=0.03)
            split_tones(soup, q, lambda P: np.full(len(P), name == 'exit'), name, mirror=s < 0)


def oval_cover(k=1.0):
    """the opening round the generator's cover, over (z, y): a rounded box"""
    c, a, b = np.array([0.1515, 0.3645]), 0.0825 * k, 0.0715 * k
    t = np.linspace(0, 2 * math.pi, 90, endpoint=False)
    f = lambda v, n: np.sign(v) * np.abs(v) ** (2 / n)
    x, y = a * f(np.cos(t), 2.35), b * f(np.sin(t), 2.35)
    w = math.radians(-14)
    return c + np.stack([x * math.cos(w) - y * math.sin(w), x * math.sin(w) + y * math.cos(w)], 1)


def tank(soup):
    b, chart = B.TANK, Tilted(B.TANK_F, 0.20)
    low, rear, front, tone = (B.space(getattr(B, n), b) for n in ('TANK_LOW', 'TANK_REAR', 'TANK_FRONT', 'TANK_TONE'))
    each = lambda line, edge: [(l, edge) for l in crossed(line, tone)]
    cap = fk.disc(b, np.array([0.0, 0.970, 0.062]), 0.0465, 60, up=(0, 0, 1))[0]
    cap = half_line(cap)
    a, c = cap[0], cap[-1]
    top = lambda p, q: (centre(p, q), CUT)
    loop = sk.chain((front, B.ROLL), *each(low, B.ROLL), (rear, B.THIN), top(rear[-1], a if a[2] < c[2] else c), (cap if a[2] < c[2] else cap[::-1], JOIN), top(c if a[2] < c[2] else a, front[0]))
    p = pk.panel(b, chart, loop, creases=[(tone, (0.0,))], h=0.05, tol=0.0005, bend=1.6, lmax=0.03)
    q = chart.uv(tone)
    zt = lambda P: np.interp(chart.uv(P)[:, 1], q[np.argsort(q[:, 1]), 1], q[np.argsort(q[:, 1]), 0])
    split_tones(soup, p, lambda P: P[:, 2] > zt(P), 'tank')


JOIN = Edge(gap=0.0010, depth=0.004)


def half_line(C):
    """the left half of a closed line across the plane of symmetry, from its one crossing to the other"""
    C = np.asarray(C)
    i = int(np.argmax(C[:, 0]))
    C = np.roll(C, -i, 0)
    n = len(C)
    k = [j for j in range(n) if C[j, 0] * C[(j + 1) % n, 0] <= 0]
    a, b = k[0], k[1]
    cut_ = lambda p, q: (p * abs(q[0]) + q * abs(p[0])) / max(abs(p[0]) + abs(q[0]), 1e-12) * np.array([0, 1, 1])
    return np.concatenate([[cut_(C[b], C[(b + 1) % n])], C[(b + 1):], C[:a + 1], [cut_(C[a], C[(a + 1) % n])]])


def seat(soup):
    b, chart = B.SEAT, Tilted(B.SEAT_F, 0.16)
    low = B.space(B.SEAT_LOW, b)
    p = pk.panel(b, chart, sk.chain((low, raw(0.004, 0.012)), (centre(low[-1], low[0]), CUT)), h=0.045, tol=0.0006, bend=2.0, lmax=0.03)
    soup.add('seat', (p.P, p.N, p.T), both=True, group='seat')


def tail(soup):
    b, chart = B.TAIL, Tilted(B.TAIL_F, 0.20)
    low, front, top, joint = (B.space(getattr(B, n), b) for n in ('TAIL_LOW', 'TAIL_FRONT', 'TAIL_TOP', 'HUMP_SIDE'))
    rear = B.lamp_edge()
    i = K.nearest(rear, low[-1])
    loop = sk.chain((joint, B.JOINT), (centre(joint[-1], rear[0]), CUT), (rear[:i + 1], B.JOINT), (low[::-1], B.ROLL), (front[::-1], B.THIN), (top[::-1], B.THIN))
    slot = K.space_line(np.array([(0.27, y, z) for y, z in B.SLOT]), b, closed=True)
    slot = np.concatenate([slot, slot[:1]]) if np.linalg.norm(slot[0] - slot[-1]) > 1e-6 else slot
    p = pk.panel(b, chart, loop, holes=[[(slot, raw(0.004, 0.012))]], h=0.05, tol=0.0005, bend=1.6, lmax=0.035)
    soup.add('paint', p, both=True, group='tail')
    back = pk.panel(fk.sunk(b, 0.011), chart, [(slot, CUT)], h=0.05, tol=0.001, bend=6)
    soup.add('plastic', (back.P, back.N, back.T), both=True, group='tail_slot')
    h = B.HUMP
    foot, side_ = B.space(B.HUMP_FOOT, h), B.space(B.HUMP_SIDE, h)
    q = pk.panel(h, UpGlobe((0.0, 0.845, -0.72), 0.22), sk.chain((foot, B.JOINT), (side_, B.JOINT), (over(h, side_[-1], foot[0]), CUT)), h=0.045, tol=0.0005, bend=1.6, lmax=0.03)
    soup.add('paint', q, both=True, group='hump')
    # the tail lamp: the end of the tail itself
    rl = rear
    m = pk.panel(b, sk.Globe((0.0, 0.822, -1.0), -1, 0.15, 0.4), sk.chain((rl, raw(0.0012, 0.006)), (under_end(b, rl[-1], rl[0]), CUT)), h=0.03, tol=0.0004, bend=3, lmax=0.02)
    soup.add('taillight', (m.P, m.N, m.T), uv=np.stack([0.5 + m.P[:, 0] / 0.27, (m.P[:, 1] - 0.758) / 0.116], 1), group='tail_lamp')
    P, N, T = m.P * [-1, 1, 1], m.N * [-1, 1, 1], m.T[:, ::-1]
    soup.add('taillight', (P, N, T), uv=np.stack([0.5 + P[:, 0] / 0.27, (P[:, 1] - 0.758) / 0.116], 1), group='tail_lamp')


def over(body, a, b, n=70):
    """the plane of symmetry over a body between two of its points, seen from above and before"""
    t = np.linspace(0, 1, n)
    c = np.array([0.0, 0.845, -0.72])
    u, v = a - c, b - c
    w0, w1 = math.atan2(u[1], u[2]), math.atan2(v[1], v[2])
    w = w0 + (w1 - w0) * t
    D = np.stack([0 * w, np.sin(w), np.cos(w)], 1)
    return body.shoot(np.broadcast_to(c, D.shape), D, 0.0, 0.5, steps=80)


def under_end(body, a, b, n=40):
    """the plane of symmetry round the tail's far end"""
    c = np.array([0.0, 0.822, -1.0])
    w = [math.atan2(p[1] - c[1], c[2] - p[2]) for p in (a, b)]
    w = np.linspace(*w, n)
    D = np.stack([0 * w, np.sin(w), -np.cos(w)], 1)
    return body.shoot(np.broadcast_to(c, D.shape), D, 0.0, 0.3)


class UpGlobe:
    """a chart round a point, unrolled from the pole at the bike's left: (bearing in the y-z plane, angle towards the left)"""

    def __init__(self, c, scale=0.2, reach=0.5):
        self.c, self.s, self.reach = np.asarray(c, float), scale, reach

    def uv(self, P):
        d = P - self.c
        r = np.linalg.norm(d, axis=1)
        a = np.arctan2(d[:, 1], d[:, 2])
        t = np.arccos(np.clip(d[:, 0] / np.maximum(r, 1e-9), -1, 1))
        return np.stack([np.cos(a) * t, np.sin(a) * t], 1) * self.s

    def rays(self, Q):
        q = Q / self.s
        t = np.hypot(q[:, 0], q[:, 1])
        k = np.where(t > 1e-9, np.sin(t) / np.maximum(t, 1e-9), 1.0)
        return np.broadcast_to(self.c, (len(q), 3)), np.stack([np.cos(t), q[:, 1] * k, q[:, 0] * k], 1)


def guard(soup):
    """the front mudguard (in the steered frame: the caller turns it with the fork): a hood that ends in a fold, the plate under it"""
    b, form = B.GUARD, B.GUARD_F
    chart = Ringed(form)

    def on(P, step):
        """a line in space moved onto the hood along its sections"""
        s, t, _ = form.at(sk.through(np.asarray(P, float), step=step))
        return form.point(s, t)

    at = lambda s, t: form.point(np.array([float(s)]), np.array([float(t)]))[0]
    lip, fold = on(B.GUARD_LIP[::-1], 0.004), on(B.GUARD_FOLD[::-1], 0.006)
    # up along the leg's front, past it a narrow roof over the tyre
    way = sk.through(np.array([(107.5, 0.10), (108.5, 0.30), (110.0, 0.52), (112.5, 0.72), (116.0, 0.86), (120.0, 0.93), (124.5, 0.95)]) * (math.pi / 180, 1), n=24)
    back = np.array([fold[-1]] + [at(s, t) for t, s in way])
    end = np.array([at(0.95 + (math.pi / 2 - 0.95) * math.sin(a), B.GUARD_END + 0.02 * (1 - math.cos(a))) for a in np.linspace(0.1, math.pi / 2, 12)])
    t1 = form.at(lip[0])[1]
    mid = np.array([at(math.pi / 2, t) for t in np.linspace(B.GUARD_END + 0.02, t1, 60)]) * (0, 1, 1)
    end[-1], lip[0] = mid[0], mid[-1]
    loop = sk.chain((lip, B.ROLL), (fold, B.HEM), (back, B.ROLL), (end, B.ROLL), (mid, CUT))
    p = pk.panel(b, chart, loop, h=0.045, tol=0.0004, bend=1.6, lmax=0.03)
    soup.add('paint', p, both=True, group='guard', node='steer')
    # the plate runs on 7 mm under the hood
    line = lambda q, step: pk.on(B.FLAP, np.array(q), 'x', 1, step=step, far=0.30, near=-0.01)
    low, top = line(B.FLAP_LOW, 0.004), line([(0.689, 0.480)] + [(z, y + 0.007) for _, y, z in B.GUARD_FOLD[1:-1]] + [(1.0125, 0.4330)], 0.012)
    q = pk.panel(B.FLAP, sk.Flat('x', 1), [(low, B.ROLL), (top, CUT)], h=0.05, tol=0.0004, bend=1.6, lmax=0.04)
    soup.add('paint', q, both=True, group='guard', node='steer')
    print('PART guard', len(p.T), '+', len(q.T), 'triangles')

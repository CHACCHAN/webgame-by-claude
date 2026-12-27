"""
What the cars after the R34 have in common: lines laid on the bodies, small parts, panes, plates, wipers, the
strips under the shut lines, liners, floors, the cabin's pieces. Nothing in here knows a car: every function is given the
bodies (surfkit.Body), lines and measures it needs. Frame: the game's (x the car's left, y up, z ahead).
"""
import math

import numpy as np

import car_common as CC
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import surfkit as sk
import wheelhouse
from panelkit import CUT, Edge, on, raw, unit

ramp = sk.ramp

GAP, DOOR = Edge(gap=0.0021), Edge(gap=0.0022)
FINE, SILL = Edge(gap=0.0014), Edge(gap=0.0006)                            # between plastic parts; where a panel stands on a cover
REST = Edge(gap=0.0)                                                       # an edge that ends under rubber or another part
ARCH, HEM = raw(0.0035, 0.024), raw(0.0030, 0.012, flat=True)
PANE, HOLE, FLUSH = raw(), raw(), Edge(gap=0.0)
COARSE = dict(h=0.16, tol=0.0016, bend=12.0, turn=40.0, lmax=0.12)        # what is seen through dark glass


# ---------------------------------------------------------------------------------------------------- lines on the bodies

def side_line(pts, body, **k):
    return on(body, pts, 'x', 1, far=1.3, **k)


def top_line(pts, body, **k):
    return on(body, pts, 'y', 1, far=1.6, **k)


def front_line(pts, body, **k):
    return on(body, pts, 'z', 1, far=2.7, **k)


def rear_line(pts, body, **k):
    return on(body, pts, 'z', -1, far=2.7, **k)


def space_line(pts, body, step=0.004, closed=False, smooth=True):
    """a line given in space (it need not lie quite on the body), smoothed and laid on the body"""
    P = sk.through(pts, step=step, closed=closed) if smooth else sk.resample(np.asarray(pts, float), step, closed=closed)
    return pk.snap(body, P)


def view_line(P, body, side, step=0.002):
    """a densely given outline in the front (1) or rear (−1) view, laid on the body as it is"""
    return on(body, np.asarray(P, float), 'z', side, step=step, smooth=False, far=2.7)


def upright(body, y0, y1, side, n=60):
    """the plane of symmetry on a body between two heights, seen from the front or rear"""
    y = np.linspace(y0, y1, n)
    return body.seen(np.zeros(n), y, 'z', side, far=2.7)


def over(body, z0, z1, n=120):
    """the plane of symmetry on a body from z0 to z1, seen from above"""
    z = np.linspace(z0, z1, n)
    return body.seen(np.zeros(n), z, 'y', 1, far=1.6)


def middle(a, b, n=40):
    """the plane of symmetry between two points on it (a straight guide: `outline` lays it on the body)"""
    return np.stack([np.zeros(n), np.linspace(a[1], b[1], n), np.linspace(a[2], b[2], n)], 1)


def cut(pts, lo=None, hi=None, axis=0):
    """the part of a line between two values of one coordinate"""
    P = np.asarray(pts, float)
    ok = np.ones(len(P), bool)
    if lo is not None:
        ok &= P[:, axis] >= lo
    if hi is not None:
        ok &= P[:, axis] <= hi
    return P[ok]


def nearest(P, q):
    """the index of a line's point nearest to q (in as many coordinates as q has, None = any)"""
    d = np.zeros(len(P))
    for k, v in enumerate(q):
        if v is not None:
            d += (P[:, k] - v) ** 2
    return int(np.argmin(d))


def parted(P, *at):
    """a closed line (last ≠ first) cut at the points nearest to `at`, in its own order: the runs, neighbours sharing their ends"""
    i = [nearest(P, q) for q in at]
    n = len(P)
    P = np.roll(P, -i[0], 0)
    k = [(j - i[0]) % n for j in i] + [n]
    assert all(a < b for a, b in zip(k[:-1], k[1:])), 'the cuts are not in the order of the line'
    P = np.vstack([P, P[:1]])
    return [P[a:b + 1] for a, b in zip(k[:-1], k[1:])]


def eased(pts, w=0.008, step=0.0035):
    """a closed outline in a plane drawn round its corners: every point the mean of its surroundings, w to either side"""
    q = fk.dense(np.asarray(pts, float), 0.001)
    k = max(1, int(round(w / 0.001)))
    c = np.cumsum(np.vstack([np.zeros((1, 2)), q[-k:], q, q[:k + 1]]), 0)
    m = (c[2 * k + 1:] - c[:-(2 * k + 1)])[:len(q)] / (2 * k + 1)
    return fk.dense(m, step)


def ring(pts, body, axis='x', side=1, r=None, step=0.004, seg=5, far=2.7):
    """a closed outline drawn in a view (r: corners rounded), dense, on the body (last ≠ first)"""
    q = fk.dense(np.asarray(pts, float) if r is None else np.array(sk.rounded(pts, r, seg)), step)
    return body.seen(q[:, 0], q[:, 1], axis, side, far=1.3 if axis == 'x' else far)


# ---------------------------------------------------------------------------------------------------- small parts

def box(soup, mat, c, size, r=0.002, turn=None, **k):
    soup.add(mat, pk.bevel_box(c, size, r, 2, turn), **k)


def put(soup, mat, part, group='lamps', both=True, **k):
    """a part with or without its own texture coordinates, or a panel, into the soup"""
    part = fk.arrays(part) if isinstance(part, pk.Panel) else part
    part = settled(part) if mat == 'glass' else part
    soup.add(mat, part[:3], uv=k.pop('uv', part[3] if len(part) > 3 else None), both=both, group=group, **k)


def wound(P, N, T):
    """a patch whose normals are known (rows of points and normals): its triangles turned to look where the normals look"""
    P, N = P.reshape(-1, 3), N.reshape(-1, 3)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    return P, N, T[:, ::-1] if (fn * N[T].sum(1)).sum() < 0 else T


def under(soup, body, q, wide, deep, mat='u_seal', group='under'):
    """a dark strip well under a wide gap"""
    q = sk.resample(np.asarray(q, float), 0.03)
    n = body.normal(q)
    s = unit(np.cross(n, unit(np.gradient(q, axis=0))))
    part = (np.concatenate([q + s * wide - n * deep, q - s * wide - n * deep]), np.concatenate([n, n]), pk.grid_tris(2, len(q)))
    put(soup, mat, fk.facing(part, n.mean(0)), group)


def boxed(p, lo, hi, a=0, b=1):
    """texture coordinates 0 … 1 over a box of two of the frame's axes"""
    return np.clip(np.stack([(p[:, a] - lo[0]) / (hi[0] - lo[0]), (p[:, b] - lo[1]) / (hi[1] - lo[1])], 1), 0, 1)


def meets(body, V):
    """where the columns of a loft (rows × columns of points) pass through a body: one point for every column that does"""
    f = body(V.reshape(-1, 3)).reshape(V.shape[:2])
    out = []
    for j in range(V.shape[1]):
        i = np.flatnonzero((f[:-1, j] > 0) != (f[1:, j] > 0))
        if len(i):
            i = i[0]
            out.append(V[i, j] + (V[i + 1, j] - V[i, j]) * f[i, j] / (f[i, j] - f[i + 1, j]))
    return np.array(out)


def split(part):
    """(P, N, T, uv) → the arguments of Soup.add"""
    return part[:3], part[3]


def skinned(soup, part, name, both=True, mat='paint', **k):
    """a painted panel into the soup, with its report (mat: 'accent' for a two-tone's other colour)"""
    print('PART', name, 'normals over 2 deg off on %.1f %% of the area, 99th percentile %.1f deg' % (part.over * 100, np.percentile(part.off, 99)))
    soup.add(mat, part, both=both, group=name, **k)
    return part


def frame_at(body, c, up=(0, 1, 0), mirror=False):
    """a flat frame on a body at c: place(u to the right as seen from outside, v up, h out) → points"""
    c = np.asarray(c, float)
    n = body.normal(c[None])[0]
    e1 = unit(np.cross(np.asarray(up, float), n))
    e2 = np.cross(n, e1)
    m = np.array([-1.0, 1, 1]) if mirror else 1.0
    return lambda u, v, h: (c + np.asarray(u, float)[..., None] * e1 * (-1 if mirror else 1) + np.asarray(v, float)[..., None] * e2 + np.asarray(h, float)[..., None] * n) * m


def lens(soup, mat, o, place, top, r, both=False, group='lamps', node='body'):
    """a lens block over a flat outline: rolled rim, its picture over the outline's box"""
    p, n, t = fk.prism(o, -0.004, top, place, r=r, seg=3)
    lo, hi = o.min(0), o.max(0)
    a = place(np.zeros(1), np.zeros(1), np.zeros(1))[0]
    e1 = unit(place(np.full(1, 1e-3), np.zeros(1), np.zeros(1))[0] - a)
    e2 = unit(place(np.zeros(1), np.full(1, 1e-3), np.zeros(1))[0] - a)
    uv = np.stack([((p - a) @ e1 - lo[0]) / (hi - lo)[0], ((p - a) @ e2 - lo[1]) / (hi - lo)[1]], 1)
    soup.add(mat, (p, n, t), uv=np.clip(uv, 0, 1), both=both, group=group, node=node)


def out_of(part):
    """turned so that it looks away from its middle"""
    P_, N, T = part[:3]
    c = 0.5 * (P_.min(0) + P_.max(0))
    fn = np.cross(P_[T[:, 1]] - P_[T[:, 0]], P_[T[:, 2]] - P_[T[:, 0]])
    return part if pk.dot(fn, P_[T].mean(1) - c).sum() >= 0 else (P_, -N, T[:, ::-1], *part[3:])


def into(part, c):
    """turned so that it looks towards the point c (the inside of a tunnel)"""
    P_, N, T = part[:3]
    fn = np.cross(P_[T[:, 1]] - P_[T[:, 0]], P_[T[:, 2]] - P_[T[:, 0]])
    return part if pk.dot(fn, np.asarray(c, float) - P_[T].mean(1)).sum() >= 0 else (P_, -N, T[:, ::-1], *part[3:])


def behind(soup, body, part, where, depth=0.0200, group='under', both=True):
    """a panel's own shape in black `depth` further in, where(points): what stands behind it is not seen through an opening"""
    c = part.P[part.T]
    ok = (where(c) & (np.abs(body(c.reshape(-1, 3)).reshape(-1, 3)) < 3e-4)).all(1)
    if not ok.any():
        return
    u, t = np.unique(part.T[ok], return_inverse=True)
    n = body.normal(part.P[u])
    soup.add('u_seal', (part.P[u] - n * depth, -n, t.reshape(-1, 3)[:, ::-1]), both=both, group=group)


def stroke(soup, mat, body, pts, w, h, group='badge', step=0.0025, closed=False, **k):
    """a raised line w wide and h high on a body (the strokes of a script): flat, with the body's normal"""
    P = pk.snap(body, sk.through(pts, step=step, closed=closed) if len(pts) > 2 else sk.resample(np.asarray(pts, float), step))
    soup.add(mat, fk.bead(body, P, w, h, closed=closed, sink=0.0004), group=group, **k)


# ---------------------------------------------------------------------------------------------------- glass

def settled(part, stiff=0.0008):
    """
    A pane as the one smooth sheet it is: its normals from a low polynomial through its heights and slopes, curved outwards everywhere
    (a windscreen or rear window even in x; a side window, which has to slide into its door, no more than a cubic). The body under it was drawn section by section and turns into bonnet, boot and pillars at its edges: a hair of
    that in the glass bent whatever it mirrored into rings and zigzags, which no real pane shows. (Its points stay where they are.)
    """
    P, N, T = part[:3]
    side = abs(P[:, 0].mean()) > 0.1
    if len(P) < 24 or np.ptp(P[:, 2] if side else P[:, 0]) < (0.2 if side else 0.9):
        return part
    k = np.array([1.0, 1, 1] if side else [0, 1, 1])
    c, n = P.mean(0) * k, unit(N.mean(0) * k)
    r = unit(np.cross([0, 1.0, 0], n)) if side else np.array([1.0, 0, 0])
    s = np.cross(n, r)
    Q = P - c
    u, v, h = Q @ r, Q @ s, Q @ n
    U, V = np.abs(u).max(), np.abs(v).max()
    power = lambda t, k, d: math.perm(k, d) * t ** max(k - d, 0)
    nu, nv, least = (3, 3, 0.0) if side else (8, 4, 0.03)
    terms = [(i, j) for i in range(0, nu + 1, 1 if side else 2) for j in range(nv + 1) if i / nu + j / nv < 1.01]
    by = lambda a, b: np.stack([power(u / U, i, a) * power(v / V, j, b) for i, j in terms], 1) / U ** a / V ** b
    A, Au, Av, bend = by(0, 0), by(1, 0), by(0, 1), (by(2, 0), by(0, 2))
    up = np.clip(N @ n, 0.05, 1.0)
    w = 0.04 * np.clip(N @ n, 0, 1) ** 3                                 # a slope weighs as much as a height 4 cm of glass away
    rows = [A, Au * w[:, None], Av * w[:, None], *(stiff * by(*d) for d in ((3, 0), (0, 3), (1, 2), (2, 1)))]
    want = [h, -(N @ r) / up * w, -(N @ s) / up * w, *[0 * h] * 4]
    hollow = [np.zeros(len(P), bool)] * 2
    for _ in range(30):
        M = np.concatenate(rows + [0.4 * b[q] for b, q in zip(bend, hollow)])
        x = np.linalg.lstsq(M, np.concatenate(want + [np.full(q.sum(), -0.44 * least) for q in hollow]), rcond=None)[0]
        now = [q | (b @ x > -least) for b, q in zip(bend, hollow)]
        if all((a == b).all() for a, b in zip(now, hollow)):
            break
        hollow = now
    return P, unit(n - (Au @ x)[:, None] * r - (Av @ x)[:, None] * s), T, *part[3:]


def pane(soup, body, chart, line, frit, rim=0.004, name='glass', low=0.0016, moulding=0.0085, thick=0.0045, top=9.0, both=False, within=None, **k):
    """
    A fixed pane in the closed line of its opening: the glass `low` under the body's surface, its black border (`frit`:
    a width or a function of the points) on the inner side, the rubber moulding between glass and body. Above the height
    `top` the moulding shines like the glass: seen from a driver's height it is flatter than a pixel there, and a dull one
    broke into dashes between two surfaces that mirror the sky. within: turns the border's inner outline (a closed line on the
    body) into another one (its corners rounded, …).
    """
    out = fk.inset(body, line, rim)
    p = pk.panel(body, chart, fk.loop_of(out, PANE), **{**dict(h=0.07, tol=0.0002, bend=0.8, turn=22, lmax=0.07), **k})
    soup.add('glass', settled(fk.lifted(p, body, -low)), group=name, both=both)
    a = fk.inset(body, line, rim + 0.001)
    b = fk.inset(body, line, (lambda Q: frit(Q) + rim) if callable(frit) else frit + rim)
    b = within(b) if within else b
    soup.add('frit', fk.band(body, chart, a, b, -low - thick), group='seals', both=both)
    if moulding:
        m = fk.inset(body, line, moulding / 2 - 0.0005)
        for high, i in fk.runs(m[:, 1] > top):
            soup.add('frit' if high else 'rubber_seal', fk.bead(body, m[i], moulding, 0.0012, sink=0.004, closed=len(i) == len(m)), group='seals', both=both)


def showing(g, body, w=0.005):
    """the opening a pane shows through: its outline drawn in by w"""
    return fk.inset(body, g, w)


def shifted(line, body, w, to=(0, -1.0, 0)):
    """an open line on a body moved by w in the surface, to the side `to`"""
    t = unit(np.gradient(line, axis=0))
    s = unit(np.cross(body.normal(line), t))
    s = np.where((s @ np.asarray(to, float) >= 0)[:, None], s, -s)
    return pk.snap(body, line + s * w)


def wiper(soup, body, axis, side, a, b, pivot, far=2.0, group='wipers', spoiler=0.0):
    """a blade from a to b on a pane (points of the view `axis`), its arm from the pivot (a point in space) to the blade's middle"""
    q = np.linspace(0, 1, 14)
    L_ = np.array(a, float) + (np.array(b, float) - np.array(a, float)) * q[:, None]
    B = body.seen(L_[:, 0], L_[:, 1], axis, side, far=far)
    N = body.normal(B)
    # rubber, spine and the claws' bridge
    soup.add('rubber_seal', pk.sweep(B, N, [(-0.0014, -0.0010), (0.0014, -0.0010), (0.0022, 0.0075), (-0.0022, 0.0075)], deg=40), group=group)
    h = 0.0075 + 0.0075 * np.sin(math.pi * q) ** 0.6
    soup.add('satin_black', pk.sweep(B + N * h[:, None], N, [(-0.0036, -0.0006), (0.0036, -0.0006), (0.0030, 0.0034), (-0.0030, 0.0034)], deg=40), group=group)
    m = B[7] + N[7] * 0.0175
    pv = np.array(pivot, float)
    P_ = np.stack([pv, pv + (m - pv) * 0.16 + N[7] * 0.006, pv + (m - pv) * 0.55 + N[7] * 0.010, m + N[7] * 0.002])
    P_ = sk.through(P_, n=14)
    s = np.interp(np.linspace(0, 1, 14), (0, 0.18, 0.30, 1.0), (1.9, 1.7, 1.0, 0.75))
    soup.add('satin_black', pk.sweep(P_, N[7], [(-0.0055, -0.0024), (0.0055, -0.0024), (0.0046, 0.0026), (-0.0046, 0.0026)], scale=s, deg=40), group=group)
    soup.add('satin_black', fk.turn([(0.0135, -0.012), (0.0130, 0.0060), (0.0095, 0.0095), (0.0, 0.0105)], pv, N[7], 18, deg=40)[:3], group=group)


# ---------------------------------------------------------------------------------------------------- shut lines, plates

def gap_backs(soup, lines, width=0.0050, deep=0.0046, stops=(), arches=()):
    """
    A strip under the floors of the shut lines [(body, line)], so that nobody looks through where three gaps meet: the paint's
    own material with the seam texture's coordinate on across the gap, as the floors have it (panelkit). A line may bring how
    far the strip runs on past its two ends (negative where it ends at an opening), and a finer step for tight corners.
    stops: rings round openings (a lamp's): a line that reaches one within 4 cm of its end stops there.
    arches: the lines of the wheels' openings: no strip shows in one (it ends 3 mm short of the opening's edge).
    """
    for body, q, *more in lines:
        ends, step = (*more, *((0.009, 0.009), 0.035)[len(more):])
        q = np.asarray(q, float)
        q = q[~np.isnan(q).any(1)]
        for R in stops:
            d = sk.to_segments(q, R[:-1], R[1:])
            k, at = int(np.argmin(d)), np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
            if d[k] < 0.004 and at[-1] - at[k] < 0.04:
                q, ends = q[:k + 1], (ends[0], -0.001)
            elif d[k] < 0.004 and at[k] < 0.04:
                q, ends = q[k:], (-0.001, ends[1])
        for R in arches:
            R = R[~np.isnan(R).any(1)]
            f = sk.resample(q, 0.002)
            free = ~(sk.inside(np.vstack([R[:, [2, 1]], [(R[-1, 2], -1.0), (R[0, 2], -1.0)]]), f[:, [2, 1]]) | (sk.to_segments(f, R[:-1], R[1:]) < width + 0.003))
            if not free.all() and free.any():
                run = max(np.split(np.arange(len(f)), np.nonzero(np.diff(free.astype(int)))[0] + 1), key=lambda i: len(i) if free[i[0]] else 0)
                ends = (0.0 if run[0] > 0 else ends[0], 0.0 if run[-1] < len(f) - 1 else ends[1])
                q = f[run]
        q = sk.resample(q, step)
        if len(q) < 2:
            continue
        a, b = unit(q[1] - q[0]), unit(q[-1] - q[-2])
        q = np.vstack([q[:1] - a * ends[0], q if min(ends) >= 0 else q[1:-1], q[-1:] + b * ends[1]])
        n = body.normal(q)
        s = unit(np.cross(n, unit(np.gradient(q, axis=0))))
        P_ = np.concatenate([q + s * width - n * deep, q - s * width - n * deep])
        T = pk.grid_tris(2, len(q))
        if pk.dot(np.cross(P_[T[:, 1]] - P_[T[:, 0]], P_[T[:, 2]] - P_[T[:, 0]]), n[T[:, 0] % len(q)]).sum() < 0:
            T = T[:, ::-1]
        v = np.repeat(pk.seam_v([pk.IN_GAP, -pk.IN_GAP]), len(q))
        soup.add('paint', (P_, np.concatenate([n, n]), T), np.stack([np.ones(len(v)), v], 1), both=True, group='gaps')


def joint_backs(soup, lines, width=0.0060, deep=0.00025):
    """a strip of plain paint a hair under a joint that should not show (one skin in two panels): no crack shows through"""
    for body, q in lines:
        q = sk.resample(np.asarray(q, float), 0.012)
        n = body.normal(q)
        s = unit(np.cross(n, unit(np.gradient(q, axis=0))))
        rows = [pk.snap(body, q + s * w) for w in (width, 0.0, -width)]
        N = [body.normal(r) for r in rows]
        P_ = np.concatenate([r - m * deep for r, m in zip(rows, N)])
        T = pk.grid_tris(3, len(q))
        if pk.dot(np.cross(P_[T[:, 1]] - P_[T[:, 0]], P_[T[:, 2]] - P_[T[:, 0]]), n[T[:, 0] % len(q)]).sum() < 0:
            T = T[:, ::-1]
        soup.add('paint', (P_, np.concatenate(N), T), both=True, group='gaps')


def inside_mirror(soup, m, body, y, z, foot=None, field=None, x=0.0, width=0.23, clear=0.016):
    """
    The rear-view mirror on its stalk; (y, z) = the mirror's middle, m: the cabin's mesh. The stalk ends `clear` (its radius and some millimetres)
    under the windscreen `body` and never comes through it. foot: the height of the stalk's end (else 75 mm over the mirror's middle);
    field: (width, length) of the black field on the glass, for a mirror that is glued to it.
    """
    g = body.seen(np.array([x]), np.array([foot or y + 0.075]), 'z', 1, far=2.2)[0]
    n = body.normal(g[None])[0]
    e = g - n * clear
    CC.inside_mirror(m, y, z, x, width, stalk=(float(e[1]), float(e[2])))
    if field:
        a, b = field[0] / 2, field[1] / 2
        ex, ey = np.array([1.0, 0, 0]), np.cross(n, [1.0, 0, 0])
        o = np.array([g + u * ex + v * ey for u, v in sk.rounded([(-a, -b), (a, -b), (a, b), (-a, b)], 0.3 * min(a, b) * 2, 5)])
        o = pk.snap(body, o)
        soup.add('frit', fk.facing(pk.polygon(o - body.normal(o) * 0.0066), n), group='seals')


def plate(soup, c, side, tilt, w=0.330, h=0.165, bracket=0.028, screws=True):
    """a Japanese number plate with its black frame and two bolts; c = its middle, side: 1 front, −1 rear, tilt: degrees (its top away)"""
    a = math.radians(tilt)
    up = np.array([0.0, math.cos(a), math.sin(a)])
    ex = np.array([1.0 * side, 0.0, 0.0])
    n = np.cross(ex, up)
    c = np.asarray(c, float)
    place = lambda u, v, t: c + np.asarray(u)[..., None] * ex + np.asarray(v)[..., None] * up + np.asarray(t)[..., None] * n
    o = lambda a_, b_, r: np.array(sk.rounded([(-a_, -b_), (a_, -b_), (a_, b_), (-a_, b_)], r, 4))
    soup.add('satin_black', fk.prism(o(w / 2 + 0.006, h / 2 + 0.006, 0.010), -0.010, -0.0005, place, r=0.0015, seg=1, flat=True), group='plates')
    p, nn, t = fk.prism(o(w / 2, h / 2, 0.009), -0.0010, 0.0016, place, r=0.0008, seg=1)
    uv = np.stack([0.5 + (p - c) @ ex / w, 0.5 + (p - c) @ up / h], 1)
    soup.add('plate', (p, nn, t), uv=np.clip(uv, 0, 1), group='plate')
    for u in (-0.105, 0.105):
        b = place(np.array([u]), np.array([h / 2 - 0.018]), np.array([0.0016]))[0]
        soup.add('bolt', fk.turn([(0.0060, 0.0), (0.0060, 0.0024), (0.0048, 0.0034), (0.0, 0.0034)], b, n, 6, deg=30)[:3], group='plates')
    if bracket:
        box(soup, 'satin_black', c - n * bracket, (0.22, 0.10, min(0.045, 2 * bracket - 0.014)), 0.004, group='plates')


# ---------------------------------------------------------------------------------------------------- wheels, arches, underside

def wheels(soup, rim, tyre, r_out, front, rear, spins, text='NOCTURNE', tyre_rear=None, rim_rear=None):
    """
    rim: [(material, part, uv)] of a left wheel round its centre (outer side +x); tyre / tyre_rear: the arguments of
    car_common.tyre after the radius; front / rear: dict(r, x, th, r_hat, hat, mid, half, r_in, mat, solid) of disc and caliper;
    spins: how far each wheel is turned (no two alike). Right wheels are turned, not mirrored.
    """
    made = {}
    for key, a in (('f', tyre), ('r', tyre_rear or tyre)):
        t = HK.Mesh('tyre')
        CC.tyre(t, r_out, *a, grooves=4, seg=60)
        made[key] = fk.from_mesh(t, 48, ('tire',))
    for w in ('fl', 'fr', 'rl', 'rr'):
        right, B = w[1] == 'r', rear if w[0] == 'r' else front
        turn = fk.HALF if right else None
        spin = pk.rot((1, 0, 0), spins[w])
        M = spin if turn is None else turn @ spin
        for mat, part, uv in (rim_rear or rim) if w[0] == 'r' else rim:
            soup.add(mat, fk.moved(part, M), uv=uv, node=f'spin_{w}', group='rim')
        for mat, part, uv in made[w[0]]:
            soup.add(mat, fk.moved(part, M), uv=uv, node=f'spin_{w}', group='tyre')
        d = HK.Mesh('disc')
        CC.brake_disc(d, B['r'], B['x'], thick=B['th'], r_hat=B.get('r_hat', 0.080), hat=B.get('hat', 0.030), vented=not B.get('solid'), seg=48)
        for mat, part, uv in fk.from_mesh(d, 35, ('disc',)):
            soup.add(mat, fk.moved(part, M), uv=uv, node=f'spin_{w}', group='rim')
        s = pk.Soup()
        mid = B['mid']
        fk.caliper(s, 'x', B['r'], B['x'], B['th'], 180 - mid if right else mid, B['half'], B['r_in'], material=B.get('mat', 'cal_gold'), text=B.get('text', text), side=-1 if right else 1)
        for i in s.items:
            soup.add(i['mat'], fk.moved((i['P'], i['N'], i['T']), turn), node=f'wheel_{w}', group='rim')


def liner(soup, body, arch, zc, yc=0.300, floor=0.20, top=0.655, out=0.0215, deep=(0.78, 0.60, 0.535, 0.515), swell=0.012):
    """a wheel house: a tunnel from the arch's flange (`arch`: its line in the side view, z, y) to an inner wall"""
    first = len(soup.items)
    q = np.array(sk.through([p for p in arch if p[1] > floor], step=0.03))
    c = np.array([zc, yc])
    d = q - c
    q = c + d * (1 + 0.006 / np.linalg.norm(d, axis=1))[:, None]
    x0 = body.seen(q[:, 0], np.minimum(q[:, 1], top), 'x', 1, far=1.3)[:, 0]
    x0 = np.where(np.isnan(x0), 0.84, x0) - out
    n = len(q)
    low = sk.ramp(top - 0.20, top + 0.015, q[:, 1])
    a, b, e, g = deep
    rows = [np.stack([x0, q[:, 1], q[:, 0]], 1), np.stack([np.full(n, a), q[:, 1] + swell, zc + (q[:, 0] - zc) * 1.02], 1), np.stack([np.full(n, b), q[:, 1] + swell - 0.002, zc + (q[:, 0] - zc) * 1.02], 1),
            np.stack([np.full(n, e), q[:, 1] - 0.030 * low, zc + (q[:, 0] - zc) * 0.95], 1), np.stack([np.full(n, g), floor + (q[:, 1] - floor) * 0.80, zc + (q[:, 0] - zc) * 0.80], 1)]
    soup.add('u_black', into(pk.loft(np.array(rows), closed=False, deg=40), (0.70, yc, zc)), both=True, group='under')
    wall = np.vstack([rows[-1], [(g, floor, rows[-1][-1][2]), (g, floor, rows[-1][0][2])]])
    soup.add('u_black', fk.facing(pk.polygon(wall), (1, 0, 0)), both=True, group='under')
    wheelhouse.mark(soup, first, (0.70, yc, zc))


def floor_piece(soup, o, y, mat='u_seal'):
    """a flat piece of the underside: outline (x, z) of the left half, height(s) y"""
    o = np.array(o, float)
    P_ = np.stack([o[:, 0], np.full(len(o), y) if np.isscalar(y) else np.array(y, float), o[:, 1]], 1)
    soup.add(mat, fk.facing(pk.polygon(P_), (0, -1, 0)), both=True, group='under')


def tailpipe(soup, c, a, r, length=0.33, wall=0.0040, inner=None, n=44):
    """a round tail pipe: c = the middle of its mouth, a = its axis (outwards), r = its outer radius"""
    c, a = np.asarray(c, float), unit(np.asarray(a, float))
    k = r / 0.0475
    prof = [(0.0300 * k, -length), (0.0380 * k, -length + 0.030), (r - 0.004, -0.60 * length), (r, -0.5 * length), (r, -0.0016), (r - 0.0010, 0.0), (r - wall, 0.0)]
    soup.add('u_exhaust_tip', fk.turn(prof[:4], c, a, n, deg=40)[:3], group='pipe')
    # the rolled end is one bright ring that looks back; the wall behind it goes from metal to soot
    soup.add('chrome_tip', fk.turn(prof[3:], c, a, n, deg=40, like={1: 2})[:3], group='pipe')
    soup.add('u_exhaust_tip', fk.turn([(r - wall, 0.0), (r - wall - 0.0004, -0.022)], c, a, n, deg=40)[:3], group='pipe')
    soup.add('u_exhaust', fk.turn([(r - wall - 0.0004, -0.022), (r - wall - 0.0010, -0.45 * length), (0.62 * r, -0.60 * length)], c, a, n, deg=40)[:3], group='pipe')
    soup.add('u_seal', fk.turn([(0.62 * r, -0.60 * length), (0.0, -0.60 * length)], c, a, 24, deg=40)[:3], group='pipe')


# ---------------------------------------------------------------------------------------------------- the cabin

def lining(soup, SH, HO, chart, L, belt, top, foot, rear, sunk=0.0220, z_split=None):
    """
    Headliner, pillars and quarters in one skin inside the body, seen from within. belt(z): the glass' lower edge;
    top: ((y, z), …) the plane of symmetry from the rear window forward to the windscreen; foot: (z, y) points under the side
    windows from the windscreen back; rear: how many points of the rear window's line (from the middle on) are its upper part.
    L: `screen`, `rear_glass`, `window` (their lines).
    """
    IN = fk.sunk(SH, sunk)
    screen = L['screen']
    up = L['rear_glass'][:rear]
    foot = side_line(foot, SH, smooth=False)
    mid = np.array([(0, y, z) for y, z in top], float)
    loop = sk.chain((mid, CUT), (screen, HOLE), (foot, HOLE), (up[::-1], HOLE), near=0.12)
    inn = fk.sunk(HO, 0.0055)
    W = L['window']
    z0, z1 = W[:, 2].min() + 0.03, W[:, 2].max() - 0.05
    zz = np.linspace(z0, z1, 90)
    under = side_line(np.stack([zz, belt(zz) + 0.012], 1), HO, smooth=False)
    o = np.vstack([W[W[:, 2] < z1], under[1:-1]])
    p = pk.panel(IN, chart, loop, [fk.loop_of(fk.inset(HO, o, 0.020), HOLE)], **COARSE)
    soup.add('c_lining', fk.turned_in(p), both=True, group='cabin')
    # from the lining's edge to the panes' black border, round windscreen and rear window
    for line, far in ((L['screen'], 0.5), (L['rear_glass'][:rear + 12], -0.4)):
        q = sk.resample(line, 0.03)
        n = HO.normal(q)
        s = unit(np.cross(n, unit(np.gradient(q, axis=0))))
        c = np.array([0.0, 0.0, q[:, 2].mean() + far])
        s = np.where((pk.dot(s, c - q) >= 0)[:, None], s, -s)
        a = pk.snap(IN, q - s * 0.004)
        b = pk.snap(HO, q + s * 0.014) - n * 0.0085
        r = pk.loft(np.array([a, b]), False, deg=60)
        soup.add('c_lining', fk.facing(r, (np.array([0.2, 0.9, -0.4]) - q).sum(0)), both=True, group='cabin')


def cards(soup, SH, HO, belt, doors, quarters, cloth, rest=None, sunk=0.0550):
    """door cards and quarter trims inside the flank: doors (z0, z1, y0), quarters [(z0, z1, y0)], cloth: the panel's outline (z, y)"""
    IN = fk.sunk(SH, sunk)
    for z0, z1, y0, n in ((*doors, 20), *((*q, 8) for q in quarters)):
        zz = np.linspace(z0, z1, n)
        rows = []
        for t in np.linspace(0, 1, 11):
            y = y0 + (belt(zz) - 0.004 - y0) * t
            q = IN.seen(zz, y, 'x', 1, far=1.3)
            q[:, 0] = np.where(np.isnan(q[:, 0]), 0.70, q[:, 0])
            q[:, 1:] = np.stack([y, zz], 1)
            rows.append(q)
        soup.add('c_plastic', fk.facing(pk.loft(np.array(rows), False, deg=60), (-1, 0, 0)), both=True, group='cabin')
    # the ledge between card and glass, a cloth panel
    zz = np.linspace(doors[0] - 0.06, min(q[1] for q in quarters) if quarters else doors[1], 24)
    a = side_line(np.stack([zz, belt(zz) - 0.004], 1), IN, smooth=False)
    b = side_line(np.stack([zz, belt(zz) + 0.006], 1), HO, smooth=False)
    m = min(len(a), len(b))
    a, b = (sk.resample(v, sk.poly_length(v) / (m - 1))[:m] for v in (a, b))
    m = min(len(a), len(b))
    soup.add('c_dash', fk.facing(pk.loft(np.array([a[:m], b[:m]]), False, deg=30), (0, 1, 0)), both=True, group='cabin')
    c = np.array(sk.rounded(cloth, 0.03, 4))
    IN2 = fk.sunk(SH, sunk + 0.0015)
    q = IN2.seen(c[:, 0], c[:, 1], 'x', 1, far=1.3)
    soup.add('c_cloth', fk.turned_in(pk.panel(IN2, sk.Flat('x'), fk.loop_of(q, HOLE), **COARSE)), both=True, group='cabin')


def facet_plate(soup, x0, x1, y0, y1, z, mat, lean=0.20, r=0.010, group='cabin'):
    """a flat plate on the dash that looks at the driver, leaning back by `lean`"""
    o = np.array(sk.rounded([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], r, 4))
    q = np.stack([o[:, 0], o[:, 1], z + (o[:, 1] - y0) * lean], 1)
    soup.add(mat, fk.facing(pk.polygon(q), (0, 0.2, -1)), group=group)


def dials(soup, items, look=(0, 0.2, -1.0)):
    """round instruments: (x, y, z, radius)"""
    for x, y, z, r in items:
        c = np.array([x, y, z])
        for a, b, mat, h in ((r, r * 0.95, 'c_metal', 0.004), (r * 0.95, r * 0.70, 'c_dial', 0.0025), (r * 0.70, 0.0, 'c_leather', 0.0025)):
            soup.add(mat, fk.turn([(a, h), (b, h)] if b else [(a, h), (0.0, h)], c, unit(np.array(look, float)), 28, deg=40)[:3], group='cabin')


def cabin_face(soup, pts, mat, look, both=False):
    soup.add(mat, fk.facing(pk.polygon(np.array(pts, float)), look), both=both, group='cabin')


def belts(soup, pts):
    """the seat belts' webbing from the pillars to the seats' shoulders (points of the left one)"""
    for s in (1, -1):
        q = sk.through(np.array(pts, float) * [s, 1, 1], n=14)
        soup.add('c_leather', pk.sweep(q, (0, 0.2, 1.0), [(-0.022, -0.001), (0.022, -0.001), (0.022, 0.001), (-0.022, 0.001)], deg=40), group='cabin')
